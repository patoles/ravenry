package server

import (
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"ravenryd/internal/proto"
)

// file.stat and file.read: files on the daemon's machine, read as the
// user the daemon runs as. The hub reads a remote session's transcript
// and brief through them for the hand-off, since they are on the machine
// the session runs on. A program in a pane could read the same files.

const (
	maxStatPaths     = 64
	defaultFileLimit = 1 << 20
	maxFileLimit     = 8 << 20
	maxPathLen       = 4096
)

func checkPath(p string) error {
	if p == "" || len(p) > maxPathLen || !filepath.IsAbs(p) || strings.ContainsRune(p, 0) {
		return bad("a path is absolute, at most %d bytes", maxPathLen)
	}
	return nil
}

func (c *conn) fileStat(id uint64, data []byte) {
	var r proto.FileStatRequest
	if err := decode(data, &r); err != nil {
		c.failErr(id, err)
		return
	}
	if len(r.Paths) == 0 || len(r.Paths) > maxStatPaths {
		c.failErr(id, bad("paths holds 1 to %d paths", maxStatPaths))
		return
	}
	res := proto.FileStatResult{Files: make([]proto.FileInfo, 0, len(r.Paths))}
	for _, p := range r.Paths {
		if err := checkPath(p); err != nil {
			c.failErr(id, err)
			return
		}
		fi := proto.FileInfo{Path: p, Type: "none"}
		if st, err := os.Stat(p); err == nil {
			switch {
			case st.Mode().IsRegular():
				fi.Type = "file"
			case st.IsDir():
				fi.Type = "dir"
			default:
				fi.Type = "other"
			}
			size := st.Size()
			fi.Size = &size
			fi.ModifiedAt = stamp(st.ModTime())
		}
		res.Files = append(res.Files, fi)
	}
	c.reply(id, "file.stat", res)
}

func (c *conn) fileRead(id uint64, data []byte) {
	var r proto.FileReadRequest
	if err := decode(data, &r); err != nil {
		c.failErr(id, err)
		return
	}
	if err := checkPath(r.Path); err != nil {
		c.failErr(id, err)
		return
	}
	if r.Offset != nil && r.Tail != nil {
		c.failErr(id, bad("give offset or tail, not both"))
		return
	}
	if (r.Offset != nil && *r.Offset < 0) || (r.Tail != nil && *r.Tail < 1) {
		c.failErr(id, bad("offset is 0 or more, tail 1 or more"))
		return
	}
	limit := defaultFileLimit
	if r.Limit != nil {
		if *r.Limit < 1 || *r.Limit > maxFileLimit {
			c.failErr(id, bad("limit must be between 1 and %d", maxFileLimit))
			return
		}
		limit = *r.Limit
	}
	format := r.Format
	if format == "" {
		format = "text"
	}
	if format != "text" && format != "raw" {
		c.failErr(id, bad("format must be text or raw"))
		return
	}
	f, err := os.Open(r.Path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			c.failErr(id, notFound("no file %s", r.Path))
		} else {
			c.failErr(id, err)
		}
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		c.failErr(id, err)
		return
	}
	if !st.Mode().IsRegular() {
		c.failErr(id, errors.New(r.Path+" is not a regular file"))
		return
	}
	size := st.Size()
	from := int64(0)
	if r.Offset != nil {
		from = min(*r.Offset, size)
	} else if r.Tail != nil {
		from = max(0, size-*r.Tail)
	}
	n := min(int64(limit), size-from)
	if r.Tail != nil {
		// The tail's end is the file's end; a limit shorter than the tail
		// keeps its last bytes.
		if size-from > int64(limit) {
			from = size - int64(limit)
		}
		n = size - from
	}
	buf := make([]byte, n)
	got, err := f.ReadAt(buf, from)
	if err != nil && !errors.Is(err, io.EOF) {
		c.failErr(id, err)
		return
	}
	buf = buf[:got]
	res := proto.FileReadResult{Path: r.Path, Size: size, ModifiedAt: stamp(st.ModTime()), From: from, To: from + int64(got)}
	if format == "raw" {
		s := base64.StdEncoding.EncodeToString(buf)
		res.Data = &s
	} else {
		t := string(buf)
		if !utf8.ValidString(t) {
			t = strings.ToValidUTF8(t, "�")
		}
		res.Text = &t
	}
	c.reply(id, "file.read", res)
}

// file.put: a file the person sends to a session on this machine (a
// picture pasted into its chat, a file dropped on it), written where the
// session can open it: a folder named .inbox, made when missing inside a
// folder that exists. Only the person's connection (the hub, with the
// answer key over ssh) may write (personOnly, peer.go); a file is created, never replaced; the
// name is plain (no slash, no leading dot); at most 32 MiB.

const maxPutBytes = 32 << 20

func (c *conn) filePut(id uint64, data []byte) {
	var r proto.FilePutRequest
	if err := decode(data, &r); err != nil {
		c.failErr(id, err)
		return
	}
	p, err := inboxTarget(r.Path)
	if err != nil {
		c.failErr(id, err)
		return
	}
	body, err := base64.StdEncoding.DecodeString(r.Data)
	if err != nil {
		c.failErr(id, bad("data is base64"))
		return
	}
	if len(body) == 0 || len(body) > maxPutBytes {
		c.failErr(id, bad("a file holds 1 byte to %d MiB", maxPutBytes>>20))
		return
	}
	if err := makeInbox(filepath.Dir(p)); err != nil {
		c.failErr(id, err)
		return
	}
	name := filepath.Base(p)
	f, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		if errors.Is(err, fs.ErrExist) {
			c.failErr(id, bad("%s is there already: a file is never replaced", name))
		} else {
			c.failErr(id, err)
		}
		return
	}
	if _, err := f.Write(body); err != nil {
		f.Close()
		os.Remove(p)
		c.failErr(id, err)
		return
	}
	if err := f.Close(); err != nil {
		os.Remove(p)
		c.failErr(id, err)
		return
	}
	st, _ := os.Stat(p)
	res := proto.FilePutResult{Path: p, Size: int64(len(body))}
	if st != nil {
		res.ModifiedAt = stamp(st.ModTime())
	}
	c.reply(id, "file.put", res)
}

// inboxTarget checks a path file.put and file.part write: <folder>/.inbox/<name>,
// the name plain (no slash, no leading dot).
func inboxTarget(path string) (string, error) {
	if err := checkPath(path); err != nil {
		return "", err
	}
	p := filepath.Clean(path)
	name := filepath.Base(p)
	dir := filepath.Dir(p)
	if filepath.Base(dir) != ".inbox" || name == "" || strings.HasPrefix(name, ".") || strings.ContainsAny(name, "/\\") || len(name) > 200 {
		return "", bad("a file is put only in a folder named .inbox, with a plain name")
	}
	return p, nil
}

// makeInbox makes the .inbox folder in a folder that exists (mode 0700,
// a real folder, never a link to one elsewhere), kept out of git.
func makeInbox(dir string) error {
	parent := filepath.Dir(dir)
	if st, err := os.Stat(parent); err != nil || !st.IsDir() {
		return notFound("no folder %s", parent)
	}
	if err := os.Mkdir(dir, 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
		return err
	}
	if st, err := os.Lstat(dir); err != nil || !st.IsDir() {
		return bad("%s is not a folder", dir)
	}
	// Kept out of git, as the hub's own .inbox on its machine is.
	if gi := filepath.Join(dir, ".gitignore"); !exists(gi) {
		os.WriteFile(gi, []byte("# Files sent from Ravenry. Kept out of git.\n*\n"), 0o600)
	}
	return nil
}

// file.part: a file the person sends, of any size (a video), in parts of
// at most 8 MiB, each written at its offset of a hidden file of its own
// upload in the .inbox (.<upload>.part); the last puts the whole file at
// its name, created, never replacing one: a name taken gets -2, -3, up to
// -50. A part out of order is refused (the hub sends the file again from
// its start); a cut-off upload's hidden file goes after a day.

const (
	maxPartBytes = 8 << 20
	partMaxAge   = 24 * time.Hour
)

var uploadID = regexp.MustCompile(`^[A-Za-z0-9_-]{4,64}$`)

func (c *conn) filePart(id uint64, data []byte) {
	var r proto.FilePartRequest
	if err := decode(data, &r); err != nil {
		c.failErr(id, err)
		return
	}
	p, err := inboxTarget(r.Path)
	if err != nil {
		c.failErr(id, err)
		return
	}
	if !uploadID.MatchString(r.Upload) {
		c.failErr(id, bad("an upload is 4 to 64 letters, digits, - or _"))
		return
	}
	body, err := base64.StdEncoding.DecodeString(r.Data)
	if err != nil {
		c.failErr(id, bad("data is base64"))
		return
	}
	if len(body) > maxPartBytes || (len(body) == 0 && !(r.Last && r.Offset > 0)) || r.Offset < 0 {
		c.failErr(id, bad("a part holds 1 byte to %d MiB", maxPartBytes>>20))
		return
	}
	dir := filepath.Dir(p)
	part := filepath.Join(dir, "."+r.Upload+".part")
	var f *os.File
	if r.Offset == 0 {
		if err := makeInbox(dir); err != nil {
			c.failErr(id, err)
			return
		}
		prunParts(dir)
		os.Remove(part)
		f, err = os.OpenFile(part, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	} else {
		st, serr := os.Lstat(part)
		if serr != nil || !st.Mode().IsRegular() {
			c.failErr(id, notFound("no upload %s here: send it again from its start", r.Upload))
			return
		}
		if st.Size() != r.Offset {
			c.failErr(id, bad("upload %s has %d bytes, not %d: send it again from its start", r.Upload, st.Size(), r.Offset))
			return
		}
		f, err = os.OpenFile(part, os.O_WRONLY|os.O_APPEND, 0o600)
	}
	if err != nil {
		c.failErr(id, err)
		return
	}
	if _, err := f.Write(body); err != nil {
		f.Close()
		os.Remove(part)
		c.failErr(id, err)
		return
	}
	if err := f.Close(); err != nil {
		os.Remove(part)
		c.failErr(id, err)
		return
	}
	size := r.Offset + int64(len(body))
	if !r.Last {
		c.reply(id, "file.part", proto.FilePartResult{Path: p, Size: size})
		return
	}
	// The whole file at its name: linked, so a file there is never replaced.
	name := filepath.Base(p)
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	for k := 1; k <= 50; k++ {
		to := p
		if k > 1 {
			to = filepath.Join(dir, fmt.Sprintf("%s-%d%s", stem, k, ext))
		}
		err := os.Link(part, to)
		if errors.Is(err, fs.ErrExist) {
			continue
		}
		if err != nil {
			os.Remove(part)
			c.failErr(id, err)
			return
		}
		os.Remove(part)
		res := proto.FilePartResult{Path: to, Size: size, Done: true}
		if st, _ := os.Stat(to); st != nil {
			res.ModifiedAt = stamp(st.ModTime())
		}
		c.reply(id, "file.part", res)
		return
	}
	os.Remove(part)
	c.failErr(id, bad("too many files named %s there already", name))
}

// prunParts removes the hidden files of uploads cut off more than a day ago.
func prunParts(dir string) {
	names, _ := os.ReadDir(dir)
	for _, n := range names {
		if !strings.HasPrefix(n.Name(), ".") || !strings.HasSuffix(n.Name(), ".part") {
			continue
		}
		if info, err := n.Info(); err == nil && info.Mode().IsRegular() && time.Since(info.ModTime()) > partMaxAge {
			os.Remove(filepath.Join(dir, n.Name()))
		}
	}
}

func exists(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}
