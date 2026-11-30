package dev.ravenry.app

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File

/**
 * The page's file inputs (the chat's photo button, the composer's Attach, the
 * plan's boxes): the phone's own menu, as a browser gives it. Android's
 * document picker (no storage permission: it hands the app only what the
 * person picked) and, when the input takes pictures, the phone's photos and
 * the camera beside it (the attach picture A: "its photos, the camera or a
 * file"). A photo taken
 * is written to the app's cache (the FileProvider's shots/) and handed to the
 * page as a content URI; the page posts it as it posts a picked file
 * (POST /api/inbox).
 */
object FileChooser {
    /** Whether an input with these accepted types takes pictures (none named: any file, pictures too). */
    fun takesPictures(types: List<String>): Boolean = types.isEmpty() || types.any { it == "*/*" || it.startsWith("image/") }

    /** Where a photo taken from the menu is written. */
    fun shotFile(ctx: Context): File {
        val dir = File(ctx.cacheDir, "shots").apply { mkdirs() }
        return File(dir, "photo-${System.currentTimeMillis()}.jpg")
    }

    fun uriOf(ctx: Context, f: File): Uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", f)

    /** The camera's intent, writing to `shot`, or null when no camera app takes it. */
    fun cameraIntent(ctx: Context, shot: File): Intent? {
        val uri = uriOf(ctx, shot)
        val cam = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, uri)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        cam.clipData = ClipData.newRawUri("photo", uri)
        return if (cam.resolveActivity(ctx.packageManager) != null) cam else null
    }

    /** The phone's own photo picker (Android 13 and later, and older ones updated for it), or null. */
    fun photosIntent(ctx: Context, multiple: Boolean): Intent? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return null
        val i = Intent(MediaStore.ACTION_PICK_IMAGES)
        if (multiple) i.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(10, MediaStore.getPickImagesMaxLimit()))
        return if (i.resolveActivity(ctx.packageManager) != null) i else null
    }

    /**
     * The menu: the document picker for `types` (several when `multiple`), with
     * the phone's photos and the camera writing to `shot` beside it when the
     * input takes pictures (`shot` given) and the phone has them.
     */
    fun intent(ctx: Context, types: List<String>, multiple: Boolean, shot: File?): Intent {
        val docs = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(types.singleOrNull() ?: "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        if (types.size > 1) docs.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
        if (shot == null) return docs
        val more = listOfNotNull(photosIntent(ctx, multiple), cameraIntent(ctx, shot))
        if (more.isEmpty()) return docs
        return Intent.createChooser(docs, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, more.toTypedArray())
    }

    /**
     * What the menu gave back, for the page: the files picked, else the photo
     * taken (written to `shot`), else nothing (the person went back).
     */
    fun chosen(ctx: Context, ok: Boolean, data: Intent?, shot: File?): Array<Uri>? {
        if (!ok) { shot?.delete(); return null }
        val shotUri = shot?.takeIf { it.exists() && it.length() > 0 }?.let { uriOf(ctx, it) }
        // A camera app may hand back the photo's own URI as its data: that is the photo, not a file picked.
        val clip = data?.clipData
        val picked = (if (clip != null) (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri } else listOfNotNull(data?.data)).distinct().filter { it != shotUri }
        if (picked.isNotEmpty()) { shot?.delete(); return picked.toTypedArray() }
        if (shotUri != null) return arrayOf(shotUri)
        shot?.delete()
        return null
    }
}
