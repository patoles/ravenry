// The flow check's hands and eyes inside the app (scripts/flowcheck.mjs): a
// library the check loads into a copy of the packaged test twin
// (DYLD_INSERT_LIBRARIES, the copy signed again ad hoc without the hardened
// runtime; build/package is never touched). It knows nothing of the app's own
// types: it reads only what AppKit holds of what is drawn (each view's class,
// place, whether it is in sight, its words, its fill and ring as its layer has
// them, the window's pixels as the window server composes them) and it acts
// only as the person does, with mouse and key events through NSApplication's
// sendEvent, the app's own loop running between them (hub states, timers and
// the app's builds go on as on his Mac; nothing is called inside the app).
// So it runs on any build, 0.1.126 included, and a check can never pass on a
// state the app holds but does not draw (docs/FLOWS.md, why seencheck missed).
//
// One JSON request a line on the Unix socket FLOW_DRIVER_SOCK, one JSON answer
// a line, run on the main thread as a run loop source (never a dispatch block:
// the main queue, where the app takes its hub states, keeps running while a
// request waits).
//
//   {op:"windows"}                           the app's windows
//   {op:"tree", win?, all?}                  the key window's views in sight (all: hidden ones too)
//   {op:"click", x, y, clicks?, mods?, until?, timeout?}   a press and release at (x, y) (top-left, points)
//   {op:"key", key, mods?, until?, timeout?} a key down and up ("a", "Escape", "Return", "Left", "w"+cmd...)
//   {op:"type", text, settleMs?}             each character a key, each one timed until the box shows it
//   {op:"scroll", x, y, dy}                  scroll wheel lines over (x, y)
//   {op:"wait", until, timeout?}             the app's loop run until `until` holds
//   {op:"pump", ms}                          the app's loop run for ms
//   {op:"focus"}                             the field with the keyboard: its words, selection, marked text
//   {op:"shot", path, x?, y?, w?, h?}        a PNG of the window (or a part) as the window server composes it
//   {op:"sample", x, y, w, h}                the mean colour of that part of the window's pixels
//   {op:"size", w, h}                        the window's content size
//   {op:"appearance", dark}                  the app's appearance
//   {op:"menu", pick?, clear?}               the menu the app opened last (kept, never shown): its items; pick runs one
//   {op:"popover", clear?}                   the popover the app asked for last (kept, never shown): its words
//   {op:"alerts", clear?}                    the alerts the app ran (kept, answered with their last button)
//   {op:"keywin"}                            the window made key inside the app (never the app made active)
//   {op:"pasteboard", files?, text?}         what the app's pasteboard holds now (files: their paths), as a copy in
//                                            Finder puts them there; then Cmd+V pastes them as his does
//   {op:"pasteboard", read:true}            the words on the app's pasteboard now (its string), nothing changed
//   {op:"move", x, y, until?, timeout?}      the pointer moved to (x, y): a mouse-moved event, as the pointer's own
//   {op:"drag", x, y, x2, y2, steps?, until?} a press at (x, y) dragged to (x2, y2) and released there
//   {op:"cursor", x, y}                      the pointer's cursor at (x, y), as AppKit gives it: `update`, what the view
//                                            under it sets on a cursor update (sent to that view, as AppKit sends it,
//                                            when (x, y) is in a tracking area that asks for them; null when none
//                                            is), `rects`, the cursor of every cursor rect there (each view's own,
//                                            asked for again), in the window's order, and `appkit`, the cursor AppKit
//                                            itself sets for a pointer at (x, y) (its cursor rects, and where none
//                                            is, the cursor update it sends: _setCursorForMouseLocation:)
//   {op:"glyphs", x, y, w, h}                the glyphs drawn in that part of the window: each visible character of
//                                            every text view laid out by its layout manager (TextKit 1; a TextKit 2
//                                            view is left as it is), its rect as the layout manager places it, in
//                                            sight only (spaces and line breaks left out)
//
// The app's general pasteboard is the check's own (a pasteboard of a unique name, +generalPasteboard answering it),
// never the person's clipboard: what a flow copies or pastes never touches his.
//
// `until`: {text|re|label, in?: [x,y,w,h], gone?: true, count?: n} or {all:[...]} / {any:[...]}; a node
// matches on its words or its accessibility label. Timed answers give `ms`: from the event posted to the
// condition holding and the window displayed.

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#include <dlfcn.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>
#include <objc/runtime.h>

typedef CGImageRef (*WLCI)(CGRect, uint32_t, uint32_t, uint32_t);

@interface FlowDriver : NSObject
@property (strong) NSDictionary *req;
@property (strong) NSDictionary *resp;
@property (strong) dispatch_semaphore_t sem;
@end

static NSString *sockPath;

// Menus and alerts never reach the person's screen: off every screen the window is, a menu or an alert would be put
// on his. A menu the app opens is kept here, its items read and not shown ({op:"menu"} lists it and picks an item, as a
// click on that item does); an alert run modal is kept and answered with its last button (Cancel, Not now).
static NSMenu *lastMenu;
static NSView *lastMenuView;
static NSMutableArray *alerts;

static NSArray *menuItems(NSMenu *m) {
    NSMutableArray *a = [NSMutableArray array];
    [m update];
    for (NSMenuItem *i in m.itemArray) {
        if (i.isSeparatorItem || i.isHidden) continue;
        [a addObject:@{ @"title": i.title ?: @"", @"enabled": @(i.isEnabled), @"on": @(i.state == NSControlStateValueOn), @"sub": i.submenu ? menuItems(i.submenu) : @[] }];
    }
    return a;
}

@interface NSMenu (FlowDriver)
@end
@implementation NSMenu (FlowDriver)
- (BOOL)flow_popUpMenuPositioningItem:(NSMenuItem *)item atLocation:(NSPoint)loc inView:(NSView *)view { lastMenu = self; lastMenuView = view; return NO; }
+ (void)flow_popUpContextMenu:(NSMenu *)menu withEvent:(NSEvent *)e forView:(NSView *)view { lastMenu = menu; lastMenuView = view; }
+ (void)flow_popUpContextMenu:(NSMenu *)menu withEvent:(NSEvent *)e forView:(NSView *)view withFont:(NSFont *)f { lastMenu = menu; lastMenuView = view; }
@end
static NSPopover *lastPopover;
@interface NSPopover (FlowDriver)
@end
@implementation NSPopover (FlowDriver)
- (void)flow_showRelativeToRect:(NSRect)r ofView:(NSView *)v preferredEdge:(NSRectEdge)e { lastPopover = self; }
@end
@interface NSAlert (FlowDriver)
@end
@implementation NSAlert (FlowDriver)
- (NSModalResponse)flow_runModal {
    NSMutableArray *b = [NSMutableArray array];
    for (NSButton *x in self.buttons) [b addObject:x.title ?: @""];
    [alerts addObject:@{ @"title": self.messageText ?: @"", @"text": self.informativeText ?: @"", @"buttons": b }];
    return NSAlertFirstButtonReturn + MAX(0, (NSInteger)self.buttons.count - 1);
}
@end
// An open or save panel never shows either: kept as cancelled.
@interface NSSavePanel (FlowDriver)
@end
@implementation NSSavePanel (FlowDriver)
- (NSModalResponse)flow_runModal { [alerts addObject:@{ @"title": @"(file panel)", @"text": self.message ?: @"", @"buttons": @[] }]; return NSModalResponseCancel; }
- (void)flow_beginSheetModalForWindow:(NSWindow *)w completionHandler:(void (^)(NSModalResponse))h { [alerts addObject:@{ @"title": @"(file panel)", @"text": self.message ?: @"", @"buttons": @[] }]; if (h) h(NSModalResponseCancel); }
@end
// The tracking areas the pointer is in (the move op's), told of its leaving when it moves out of them.
static NSHashTable *pointerAreas;
// The app's general pasteboard: the check's own, made at its first use and released when the app ends.
static NSPasteboard *flowBoard;
@interface NSPasteboard (FlowDriver)
@end
@implementation NSPasteboard (FlowDriver)
+ (NSPasteboard *)flow_generalPasteboard {
    if (!flowBoard) {
        flowBoard = [NSPasteboard pasteboardWithUniqueName];
        atexit_b(^{ [flowBoard releaseGlobally]; });
    }
    return flowBoard;
}
@end
// The cursor rects views give while the cursor op asks them (each view's resetCursorRects): their rect in the
// window and their cursor; nil the rest of the time.
static NSMutableArray *cursorRectsSeen;
@interface NSView (FlowDriverCursor)
@end
@implementation NSView (FlowDriverCursor)
- (void)flow_addCursorRect:(NSRect)r cursor:(NSCursor *)c {
    if (cursorRectsSeen && c) [cursorRectsSeen addObject:@{ @"r": [NSValue valueWithRect:[self convertRect:r toView:nil]], @"c": c, @"v": NSStringFromClass([self class]) }];
    [self flow_addCursorRect:r cursor:c];
}
@end
static NSString *cursorName(NSCursor *c) {
    if (!c) return nil;
    if (c == NSCursor.pointingHandCursor) return @"hand";
    if (c == NSCursor.IBeamCursor) return @"ibeam";
    if (c == NSCursor.arrowCursor) return @"arrow";
    if (@available(macOS 15.0, *)) { if (c == NSCursor.IBeamCursorForVerticalLayout) return @"ibeam-vertical"; }
    return @"other";
}
static void swap(Class c, SEL a, SEL b, BOOL meta) {
    Class k = meta ? object_getClass(c) : c;
    Method m1 = class_getInstanceMethod(k, a), m2 = class_getInstanceMethod(k, b);
    if (m1 && m2) method_exchangeImplementations(m1, m2);
}

static NSWindow *mainWindow(NSDictionary *req) {
    NSNumber *n = req[@"win"];
    if (n) for (NSWindow *w in NSApp.windows) if (w.windowNumber == n.integerValue) return w;
    if (NSApp.keyWindow) return NSApp.keyWindow;
    if (NSApp.mainWindow) return NSApp.mainWindow;
    NSWindow *best = nil;
    for (NSWindow *w in NSApp.windows) {
        if (!w.isVisible || [w isKindOfClass:[NSPanel class]]) continue;
        if (!best || w.frame.size.width * w.frame.size.height > best.frame.size.width * best.frame.size.height) best = w;
    }
    return best;
}

static double now(void) { return CACurrentMediaTime(); }

static NSString *hexOf(CGColorRef c) {
    if (!c) return nil;
    CGColorSpaceRef s = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGColorRef k = CGColorCreateCopyByMatchingToColorSpace(s, kCGRenderingIntentDefault, c, NULL);
    CGColorSpaceRelease(s);
    if (!k) return nil;
    const CGFloat *p = CGColorGetComponents(k);
    size_t n = CGColorGetNumberOfComponents(k);
    NSString *out = nil;
    if (n >= 4) out = [NSString stringWithFormat:@"#%02x%02x%02x%02x", (int)lround(p[0] * 255), (int)lround(p[1] * 255), (int)lround(p[2] * 255), (int)lround(p[3] * 255)];
    CGColorRelease(k);
    return out;
}

static NSString *wordsOf(NSView *v) {
    NSString *t = nil;
    if ([v isKindOfClass:[NSTextView class]]) t = ((NSTextView *)v).string;
    else if ([v isKindOfClass:[NSButton class]]) t = ((NSButton *)v).attributedTitle.string.length ? ((NSButton *)v).attributedTitle.string : ((NSButton *)v).title;
    else if ([v isKindOfClass:[NSTextField class]]) t = ((NSTextField *)v).attributedStringValue.string;
    if (t.length > 6000) t = [t substringToIndex:6000];
    return t.length ? t : nil;
}

static NSString *shortClass(NSView *v) {
    NSString *c = NSStringFromClass([v class]);
    NSRange r = [c rangeOfString:@"." options:NSBackwardsSearch];
    return r.location == NSNotFound ? c : [c substringFromIndex:r.location + 1];
}

/// A view's place in the window, top-left origin, points.
static NSRect placeOf(NSView *v, NSWindow *w) {
    NSRect r = [v convertRect:v.bounds toView:nil];
    CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
    return NSMakeRect(r.origin.x, H - NSMaxY(r), r.size.width, r.size.height);
}

/// A view in front of `v` at the window's point p that paints over it: a later sibling of `v` or of one of its
/// ancestors, shown, whose layer has an opaque fill there (the Desk over the old board it covers).
static BOOL paintedOver(NSView *v, NSPoint p) {
    for (NSView *a = v; a.superview; a = a.superview) {
        NSArray *sib = a.superview.subviews;
        NSUInteger i = [sib indexOfObjectIdenticalTo:a];
        for (NSUInteger k = i + 1; k < sib.count; k++) {
            NSView *x = sib[k];
            if (x.isHidden || x.alphaValue < 0.99) continue;
            NSPoint q = [x convertPoint:p fromView:nil];
            if (!NSPointInRect(q, x.bounds)) continue;
            CGColorRef bg = x.layer.backgroundColor;
            if ((bg && CGColorGetAlpha(bg) >= 0.99) || ([x isKindOfClass:[NSVisualEffectView class]])) return YES;
        }
    }
    return NO;
}

/// The part of `v` the window shows, in window coordinates: its bounds clipped by every clip view (a scroll view's)
/// and clipping view it sits in, and by the window.
static NSRect shownRect(NSView *v, NSWindow *w) {
    NSRect r = [v convertRect:v.bounds toView:nil];
    for (NSView *a = v.superview; a; a = a.superview) {
        if ([a isKindOfClass:[NSClipView class]] || a.clipsToBounds || a.superview == nil) r = NSIntersectionRect(r, [a convertRect:a.bounds toView:nil]);
        if (NSIsEmptyRect(r)) return NSZeroRect;
    }
    return r;
}

/// Drawn where the person sees it: not hidden or clear, inside what clips it and the window, and at one of its
/// points not painted over by a view in front (the old board under the Desk is not in sight).
static BOOL inSight(NSView *v, NSWindow *w) {
    if (v.isHiddenOrHasHiddenAncestor) return NO;
    for (NSView *a = v; a; a = a.superview) if (a.alphaValue <= 0.01) return NO;
    NSRect r = shownRect(v, w);
    if (NSIsEmptyRect(r) || r.size.width < 1 || r.size.height < 1) return NO;
    CGFloat ix = MIN(4, r.size.width / 4), iy = MIN(4, r.size.height / 4);
    NSPoint pts[5] = { NSMakePoint(NSMidX(r), NSMidY(r)), NSMakePoint(NSMinX(r) + ix, NSMinY(r) + iy), NSMakePoint(NSMaxX(r) - ix, NSMinY(r) + iy),
                       NSMakePoint(NSMinX(r) + ix, NSMaxY(r) - iy), NSMakePoint(NSMaxX(r) - ix, NSMaxY(r) - iy) };
    for (int i = 0; i < 5; i++) if (!paintedOver(v, pts[i])) return YES;
    return NO;
}

static void walk(NSView *v, NSInteger parent, NSMutableArray *out, NSWindow *w, BOOL all) {
    // A hidden view is drawn nowhere: never listed, nor anything in it (a card's old view kept hidden by a build).
    if (v.isHiddenOrHasHiddenAncestor) return;
    BOOL sight = inSight(v, w);
    NSInteger me = parent;
    if (sight || all) {
        NSRect r = placeOf(v, w);
        NSRect vis = shownRect(v, w);
        CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
        NSMutableDictionary *n = [@{ @"i": @(out.count), @"p": @(parent), @"c": shortClass(v),
                                     @"x": @(round(r.origin.x * 10) / 10), @"y": @(round(r.origin.y * 10) / 10), @"w": @(round(r.size.width * 10) / 10), @"h": @(round(r.size.height * 10) / 10),
                                     @"vx": @(vis.origin.x), @"vy": @(H - NSMaxY(vis)), @"vw": @(vis.size.width), @"vh": @(vis.size.height),
                                     @"s": @(sight) } mutableCopy];
        NSString *t = wordsOf(v);
        if (t) n[@"t"] = t;
        NSString *l = v.accessibilityLabel;
        if (l.length && ![l isEqualToString:t]) n[@"l"] = l;
        if (v.toolTip.length) n[@"tip"] = v.toolTip;
        if (v.layer) {
            NSString *bg = hexOf(v.layer.backgroundColor);
            if (bg && ![bg hasSuffix:@"00"]) n[@"bg"] = bg;
            if (v.layer.borderWidth > 0 && v.layer.borderColor) { n[@"ring"] = hexOf(v.layer.borderColor); n[@"rw"] = @(v.layer.borderWidth); }
        }
        if ([v isKindOfClass:[NSControl class]]) { n[@"en"] = @(((NSControl *)v).isEnabled); }
        if ([v isKindOfClass:[NSButton class]]) n[@"on"] = @(((NSButton *)v).state == NSControlStateValueOn);
        if ([v isKindOfClass:[NSTextField class]]) {
            NSTextField *f = (NSTextField *)v;
            if (f.isEditable) { n[@"edit"] = @YES; if (f.placeholderString.length) n[@"ph"] = f.placeholderString; }
            if (f.currentEditor) n[@"kb"] = @YES;
            NSColor *tc = [f.textColor colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
            if (tc) n[@"fg"] = [NSString stringWithFormat:@"#%02x%02x%02x%02x", (int)lround(tc.redComponent * 255), (int)lround(tc.greenComponent * 255), (int)lround(tc.blueComponent * 255), (int)lround(tc.alphaComponent * 255)];
            if (f.font) n[@"font"] = [NSString stringWithFormat:@"%@ %.1f", f.font.fontName, f.font.pointSize];
        }
        if ([v isKindOfClass:[NSTextView class]] && w.firstResponder == v) n[@"kb"] = @YES;
        if ([v isKindOfClass:[NSScrollView class]]) {
            NSClipView *cv = ((NSScrollView *)v).contentView;
            n[@"scrollY"] = @(cv.bounds.origin.y);
            n[@"docH"] = @(((NSScrollView *)v).documentView.frame.size.height);
        }
        [out addObject:n];
        me = out.count - 1;
    }
    for (NSView *s in v.subviews) walk(s, me, out, w, all);
}

/// A cheap pass for `until`: does any view in sight say this?
typedef BOOL (^NodeTest)(NSView *v, NSString *t);

static BOOL anywhere = NO;
static BOOL anyNode(NSView *v, NSWindow *w, NSRect *in, NodeTest test, NSInteger *count) {
    if (v.isHiddenOrHasHiddenAncestor) return NO;
    NSString *t = wordsOf(v);
    NSString *l = v.accessibilityLabel;
    if ((t && test(v, t)) || (l.length && test(v, l))) {
        if (anywhere || inSight(v, w)) {
            BOOL inside = YES;
            if (in) { NSRect r = placeOf(v, w); inside = NSIntersectsRect(r, *in); }
            if (inside) { if (!count) return YES; (*count)++; }
        }
    }
    for (NSView *s in v.subviews) if (anyNode(s, w, in, test, count)) return YES;
    return NO;
}

static BOOL holds(NSDictionary *c, NSWindow *w) {
    if (!c || (id)c == [NSNull null]) return YES;
    if (c[@"all"]) { for (NSDictionary *x in c[@"all"]) if (!holds(x, w)) return NO; return YES; }
    if (c[@"any"]) { for (NSDictionary *x in c[@"any"]) if (holds(x, w)) return YES; return NO; }
    if (c[@"after"]) {
        // {text, after: RE}: every view saying `text` (not hidden, anywhere in the window's document) lies below the
        // first view whose words match RE (a call folded under the seen rule).
        NSRegularExpression *rx = [NSRegularExpression regularExpressionWithPattern:c[@"after"] options:0 error:nil];
        NSString *text = c[@"text"];
        __block CGFloat ruleY = -1; __block NSInteger n = 0; __block BOOL above = NO;
        NSView *root = w.contentView.superview ?: w.contentView;
        __block void (^go)(NSView *) = nil;
        void (^walkv)(NSView *) = ^(NSView *v) {
            if (v.isHiddenOrHasHiddenAncestor) return;
            NSString *t = wordsOf(v);
            if (t) {
                NSRect r = placeOf(v, w);
                if (ruleY < 0 && rx && [rx firstMatchInString:t options:0 range:NSMakeRange(0, t.length)]) ruleY = r.origin.y;
                if ([t isEqualToString:text] && r.size.height > 0) { n++; }
            }
            for (NSView *k in v.subviews) go(k);
        };
        go = walkv;
        walkv(root);
        if (ruleY < 0 || n == 0) return NO;
        void (^check)(NSView *) = nil;
        __block void (^go2)(NSView *) = nil;
        check = ^(NSView *v) {
            if (v.isHiddenOrHasHiddenAncestor) return;
            NSString *t = wordsOf(v);
            if (t && [t isEqualToString:text] && placeOf(v, w).size.height > 0 && placeOf(v, w).origin.y < ruleY) above = YES;
            for (NSView *k in v.subviews) go2(k);
        };
        go2 = check;
        check(root);
        go = nil; go2 = nil;
        return !above;
    }
    if (c[@"focusHas"]) {
        id fr = w.firstResponder;
        if (![fr isKindOfClass:[NSTextView class]]) return NO;
        return [((NSTextView *)fr).string containsString:c[@"focusHas"]];
    }
    if (c[@"focusIs"]) {
        id fr = w.firstResponder;
        if (![fr isKindOfClass:[NSTextView class]]) return NO;
        return [((NSTextView *)fr).string isEqualToString:c[@"focusIs"]];
    }
    NSString *text = c[@"text"], *re = c[@"re"], *has = c[@"has"];
    NSRegularExpression *rx = re ? [NSRegularExpression regularExpressionWithPattern:re options:0 error:nil] : nil;
    NodeTest test = ^BOOL(NSView *v, NSString *t) {
        if (text) return [t isEqualToString:text];
        if (has) return [t containsString:has];
        if (rx) return [rx firstMatchInString:t options:0 range:NSMakeRange(0, t.length)] != nil;
        return NO;
    };
    NSRect in;
    NSRect *inp = NULL;
    NSArray *a = c[@"in"];
    if (a.count == 4) { in = NSMakeRect([a[0] doubleValue], [a[1] doubleValue], [a[2] doubleValue], [a[3] doubleValue]); inp = &in; }
    NSView *root = w.contentView.superview ?: w.contentView;
    if (c[@"count"]) {
        NSInteger n = 0;
        anywhere = [c[@"anywhere"] boolValue];
        anyNode(root, w, inp, test, &n);
        anywhere = NO;
        return n == [c[@"count"] integerValue];
    }
    anywhere = [c[@"anywhere"] boolValue];
    BOOL found = anyNode(root, w, inp, test, NULL);
    anywhere = NO;
    return [c[@"gone"] boolValue] ? !found : found;
}

/// The app's own loop, as NSApplication runs it, for up to `secs`, until `cond` holds.
static BOOL pump(double secs, BOOL (^cond)(void)) {
    double end = now() + secs, lastCheck = 0;
    for (;;) {
        @autoreleasepool {
            NSEvent *e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate dateWithTimeIntervalSinceNow:0.001] inMode:NSDefaultRunLoopMode dequeue:YES];
            if (e) [NSApp sendEvent:e];
            [NSApp updateWindows];
        }
        double t = now();
        if (cond && t - lastCheck >= 0.002) { lastCheck = t; if (cond()) return YES; }
        if (t >= end) return cond ? cond() : YES;
    }
}

static NSEventModifierFlags modsOf(NSArray *m) {
    NSEventModifierFlags f = 0;
    for (NSString *s in m) {
        if ([s isEqualToString:@"cmd"]) f |= NSEventModifierFlagCommand;
        else if ([s isEqualToString:@"shift"]) f |= NSEventModifierFlagShift;
        else if ([s isEqualToString:@"alt"]) f |= NSEventModifierFlagOption;
        else if ([s isEqualToString:@"ctrl"]) f |= NSEventModifierFlagControl;
    }
    return f;
}

static NSDictionary *keyInfo(NSString *k) {
    static NSDictionary *named;
    if (!named) named = @{
        @"Escape": @[@"\x1b", @53], @"Return": @[@"\r", @36], @"Tab": @[@"\t", @48], @"Backspace": @[@"\x7f", @51], @"Space": @[@" ", @49],
        @"Left": @[[NSString stringWithFormat:@"%C", (unichar)NSLeftArrowFunctionKey], @123], @"Right": @[[NSString stringWithFormat:@"%C", (unichar)NSRightArrowFunctionKey], @124],
        @"Down": @[[NSString stringWithFormat:@"%C", (unichar)NSDownArrowFunctionKey], @125], @"Up": @[[NSString stringWithFormat:@"%C", (unichar)NSUpArrowFunctionKey], @126],
        @"Home": @[[NSString stringWithFormat:@"%C", (unichar)NSHomeFunctionKey], @115], @"End": @[[NSString stringWithFormat:@"%C", (unichar)NSEndFunctionKey], @119],
        @"[": @[@"[", @33], @"]": @[@"]", @30], @"w": @[@"w", @13], @"a": @[@"a", @0], @"k": @[@"k", @40], @"n": @[@"n", @45], @"f": @[@"f", @3], @"1": @[@"1", @18], @"2": @[@"2", @19], @",": @[@",", @43],
    };
    NSArray *a = named[k];
    if (a) return @{ @"c": a[0], @"code": a[1] };
    return @{ @"c": k, @"code": @0 };
}

static NSEvent *keyEvent(NSWindow *w, NSEventType type, NSString *k, NSEventModifierFlags f) {
    NSDictionary *i = keyInfo(k);
    NSString *c = i[@"c"];
    // As the keyboard gives them: Shift shapes both the characters and the characters ignoring modifiers (Shift+Cmd+P
    // is "P" in both, Shift+Cmd+[ is "{"); the other modifiers leave the second one alone.
    if ((f & NSEventModifierFlagShift) && c.length == 1 && [c characterAtIndex:0] < 128) {
        NSDictionary *sh = @{ @"[": @"{", @"]": @"}", @"-": @"_", @"=": @"+", @";": @":", @"'": @"\"", @",": @"<", @".": @">", @"/": @"?", @"`": @"~", @"\\": @"|",
                              @"1": @"!", @"2": @"@", @"3": @"#", @"4": @"$", @"5": @"%", @"6": @"^", @"7": @"&", @"8": @"*", @"9": @"(", @"0": @")" };
        c = sh[c] ?: c.uppercaseString;
    }
    NSString *ign = c;
    return [NSEvent keyEventWithType:type location:NSZeroPoint modifierFlags:f timestamp:[NSProcessInfo processInfo].systemUptime windowNumber:w.windowNumber
                             context:nil characters:c charactersIgnoringModifiers:ign isARepeat:NO keyCode:(unsigned short)[i[@"code"] intValue]];
}

static double finishDraw(NSWindow *w, double t0) {
    [w displayIfNeeded];
    [CATransaction flush];
    return (now() - t0) * 1000;
}

static NSDictionary *timedUntil(NSDictionary *req, NSWindow *w, double t0) {
    NSDictionary *until = req[@"until"];
    double timeout = req[@"timeout"] ? [req[@"timeout"] doubleValue] / 1000 : 5;
    if (!until || (id)until == [NSNull null]) {
        pump([req[@"settleMs"] ?: @60 doubleValue] / 1000, nil);
        return @{ @"ok": @YES, @"ms": @(finishDraw(w, t0)) };
    }
    BOOL ok = pump(timeout, ^BOOL { return holds(until, w); });
    double ms = finishDraw(w, t0);
    return @{ @"ok": @(ok), @"ms": @(ms) };
}

static CGImageRef windowImage(NSWindow *w) {
    static WLCI f;
    if (!f) { void *h = dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", RTLD_NOW); if (h) f = (WLCI)dlsym(h, "CGWindowListCreateImage"); }
    if (f) { CGImageRef i = f(CGRectNull, 8, (uint32_t)w.windowNumber, 1 | 8); if (i) return i; }
    NSView *root = w.contentView.superview ?: w.contentView;
    NSBitmapImageRep *rep = [root bitmapImageRepForCachingDisplayInRect:root.bounds];
    [root cacheDisplayInRect:root.bounds toBitmapImageRep:rep];
    return CGImageRetain(rep.CGImage);
}

// ------------------------------------------------------------ his window, the key one
// Off every screen the app is never made the active app (that would take the keyboard from the person's own screen),
// and AppKit gives an app that is not active no key window: a click on a text box then only asks for the window to
// come forward (the box never takes the keyboard), and a menu bar key's action, sent to the key window's responders,
// finds none. The person works in the key window of the app in front; for a window that is not key these two do
// what AppKit does for the key one, and the answer says so (`keyedByCheck`, `menuByCheck`).

/** The menu item whose key equivalent is this key (hidden items that take theirs when hidden too). */
static NSMenuItem *menuItemFor(NSMenu *m, NSString *chars, NSEventModifierFlags f) {
    NSEventModifierFlags all = NSEventModifierFlagCommand | NSEventModifierFlagShift | NSEventModifierFlagOption | NSEventModifierFlagControl;
    NSEventModifierFlags want = f & all;
    for (NSMenuItem *i in m.itemArray) {
        if (i.submenu) { NSMenuItem *x = menuItemFor(i.submenu, chars, f); if (x) return x; continue; }
        if (i.isHidden && !i.allowsKeyEquivalentWhenHidden) continue;
        NSString *ke = i.keyEquivalent;
        if (!ke.length || !i.action) continue;
        NSEventModifierFlags mask = i.keyEquivalentModifierMask & all;
        unichar k0 = [ke characterAtIndex:0];
        // A capital letter as the key equivalent carries Shift (AppKit's rule).
        if (ke.length == 1 && k0 < 128 && isupper(k0)) mask |= NSEventModifierFlagShift;
        BOOL same = [ke isEqualToString:chars] || (ke.length == 1 && k0 < 128 && isalpha(k0) && [ke.lowercaseString isEqualToString:chars.lowercaseString]);
        if (same && mask == want) return i;
    }
    return nil;
}

/** Who takes the item's action as for the key window: its target, else the window's responder chain, the window's
 * delegate, the app and its delegate. */
static id menuTarget(NSMenuItem *i, NSWindow *w) {
    SEL a = i.action;
    if (i.target) return [i.target respondsToSelector:a] ? i.target : nil;
    for (NSResponder *r = w.firstResponder; r; r = r.nextResponder) if ([r respondsToSelector:a]) return r;
    if (w.delegate && [(id)w.delegate respondsToSelector:a]) return w.delegate;
    if ([NSApp respondsToSelector:a]) return NSApp;
    if (NSApp.delegate && [(id)NSApp.delegate respondsToSelector:a]) return NSApp.delegate;
    return nil;
}

/** The editable text box at a view (itself or the box it sits in), or nil. */
static NSView *textBoxAt(NSView *v) {
    for (NSView *x = v; x; x = x.superview) {
        if ([x isKindOfClass:[NSTextField class]] && ((NSTextField *)x).isEditable) return x;
        if ([x isKindOfClass:[NSTextView class]] && ((NSTextView *)x).isEditable && !((NSTextView *)x).isFieldEditor) return x;
    }
    return nil;
}

static NSDictionary *run(NSDictionary *req) {
    NSString *op = req[@"op"];
    if ([op isEqualToString:@"ping"]) return @{ @"ok": @YES, @"pid": @(getpid()), @"windows": @(NSApp.windows.count) };
    if ([op isEqualToString:@"windows"]) {
        NSMutableArray *a = [NSMutableArray array];
        for (NSWindow *w in NSApp.windows) {
            [a addObject:@{ @"n": @(w.windowNumber), @"title": w.title ?: @"", @"c": NSStringFromClass([w class]), @"visible": @(w.isVisible), @"key": @(w.isKeyWindow), @"main": @(w.isMainWindow),
                            @"x": @(w.frame.origin.x), @"y": @(w.frame.origin.y), @"w": @(w.frame.size.width), @"h": @(w.frame.size.height), @"sheet": @(w.isSheet), @"modal": @(NSApp.modalWindow == w) }];
        }
        return @{ @"ok": @YES, @"windows": a, @"key": @(NSApp.keyWindow.windowNumber), @"active": @(NSApp.isActive) };
    }
    NSWindow *w = mainWindow(req);
    if (!w) return @{ @"ok": @NO, @"error": @"no window" };
    if ([op isEqualToString:@"tree"]) {
        double t0 = now();
        [w.contentView layoutSubtreeIfNeeded];
        NSMutableArray *out = [NSMutableArray array];
        walk(w.contentView.superview ?: w.contentView, -1, out, w, [req[@"all"] boolValue]);
        id fr = w.firstResponder;
        return @{ @"ok": @YES, @"nodes": out, @"win": @(w.windowNumber), @"title": w.title ?: @"", @"w": @(w.frame.size.width), @"h": @(w.frame.size.height),
                  @"firstResponder": fr ? NSStringFromClass([fr class]) : @"", @"ms": @((now() - t0) * 1000) };
    }
    if ([op isEqualToString:@"click"]) {
        CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
        NSPoint p = NSMakePoint([req[@"x"] doubleValue], H - [req[@"y"] doubleValue]);
        NSEventModifierFlags f = modsOf(req[@"mods"]);
        NSInteger clicks = req[@"clicks"] ? [req[@"clicks"] integerValue] : 1;
        BOOL right = [req[@"right"] boolValue];
        NSView *root0 = w.contentView.superview ?: w.contentView;
        NSView *hit0 = [root0 hitTest:[root0.superview ?: root0 convertPoint:p fromView:nil]];
        NSView *box = right ? nil : textBoxAt(hit0);
        double t0 = now();
        for (NSInteger k = 1; k <= clicks; k++) {
            NSEvent *down = [NSEvent mouseEventWithType:right ? NSEventTypeRightMouseDown : NSEventTypeLeftMouseDown location:p modifierFlags:f timestamp:[NSProcessInfo processInfo].systemUptime
                                           windowNumber:w.windowNumber context:nil eventNumber:0 clickCount:k pressure:1];
            NSEvent *up = [NSEvent mouseEventWithType:right ? NSEventTypeRightMouseUp : NSEventTypeLeftMouseUp location:p modifierFlags:f timestamp:[NSProcessInfo processInfo].systemUptime
                                         windowNumber:w.windowNumber context:nil eventNumber:0 clickCount:k pressure:0];
            // Both into the app's queue, taken by its loop as the window server's are (NSApp.currentEvent is each one
            // as it is handled); a control's press tracks the mouse and takes the release from the queue itself.
            [NSApp postEvent:down atStart:NO];
            [NSApp postEvent:up atStart:NO];
        }
        NSMutableDictionary *r = [timedUntil(req, w, t0) mutableCopy];
        NSView *root = w.contentView.superview ?: w.contentView;
        NSView *hit = [root hitTest:[root.superview ?: root convertPoint:p fromView:nil]];
        if (hit) r[@"hit"] = shortClass(hit);
        // What the click landed on (the view at its point as it was pressed).
        if (hit0) {
            r[@"hitBefore"] = shortClass(hit0);
            // Named by the nearest of it and its holders that has a name (a button's icon inside the button).
            NSInteger up = 0;
            for (NSView *x = hit0; x && up < 4; x = x.superview, up++) if (x.accessibilityLabel.length) { r[@"hitBeforeLabel"] = x.accessibilityLabel; break; }
        }
        // A text box clicked in a window that is not key: it takes the keyboard, as a click gives it in the key window.
        if (box && !w.isKeyWindow) {
            id fr = w.firstResponder;
            BOOL has = fr == box || ([fr isKindOfClass:[NSTextView class]] && ((NSTextView *)fr).delegate == (id)box);
            if (!has) { [w makeFirstResponder:box]; pump(0.03, nil); r[@"keyedByCheck"] = @YES; }
        }
        return r;
    }
    if ([op isEqualToString:@"cursor"]) {
        // Off every screen the app is never in front, so AppKit sets no cursor for it: here it is asked as AppKit asks
        // when the pointer is at (x, y). A cursor update goes to the view under the pointer (its hit test), whose own
        // cursorUpdate: sets the cursor or, by NSView's default, sends it up to the view it is in (a text view sets
        // the I-beam there); the event names the area it is for (below).
        CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
        NSPoint p = NSMakePoint([req[@"x"] doubleValue], H - [req[@"y"] doubleValue]);
        NSView *root = w.contentView.superview ?: w.contentView;
        NSView *hit = [root hitTest:[root.superview ?: root convertPoint:p fromView:nil]];
        NSTrackingArea *area = nil;
        __block void (^walk)(NSView *) = nil;
        NSMutableArray *rects = [NSMutableArray array];
        cursorRectsSeen = rects;
        void (^body)(NSView *) = ^(NSView *v) {
            if (v.isHiddenOrHasHiddenAncestor) return;
            [v discardCursorRects];
            [v resetCursorRects];
            for (NSView *k in v.subviews) walk(k);
        };
        walk = body;
        walk(root);
        walk = nil;
        cursorRectsSeen = nil;
        // The area the update is for: the nearest one asking for cursor updates at the point, from the view under the
        // pointer out (its own, else the view it is in, a text view's over its text).
        for (NSView *v = hit; v && !area; v = v.superview) {
            NSPoint lp = [v convertPoint:p fromView:nil];
            for (NSTrackingArea *a in v.trackingAreas) {
                NSRect r = (a.options & NSTrackingInVisibleRect) ? v.visibleRect : a.rect;
                if ((a.options & NSTrackingCursorUpdate) && NSPointInRect(lp, r)) { area = a; break; }
            }
        }
        NSMutableArray *at = [NSMutableArray array];
        for (NSDictionary *x in rects) if (NSPointInRect(p, [x[@"r"] rectValue])) [at addObject:@{ @"cursor": cursorName(x[@"c"]), @"view": x[@"v"] }];
        NSString *update = nil;
        if (area && hit) {
            [NSCursor.arrowCursor set];
            NSEvent *e = [NSEvent enterExitEventWithType:NSEventTypeCursorUpdate location:p modifierFlags:0 timestamp:[NSProcessInfo processInfo].systemUptime
                                            windowNumber:w.windowNumber context:nil eventNumber:0 trackingNumber:(NSInteger)area userData:NULL];
            [hit cursorUpdate:e];
            update = cursorName(NSCursor.currentCursor);
            [NSCursor.arrowCursor set];
        }
        // What AppKit itself sets there: the window's cursor rects made again (taken while the app is not in front, as
        // they are in front) and the pointer's place given to AppKit's own choice of a cursor, which reads the rects
        // and, where none is, sends a cursor update to the tracking area there (a text view's, under what lies over
        // it: the I-beam of the brief left under the Desk, 2026-12-03). Off every screen the app sets no cursor of
        // its own, so this asks for the one it would.
        NSString *appkit = nil;
        SEL choose = NSSelectorFromString(@"_setCursorForMouseLocation:");
        if ([w respondsToSelector:choose]) {
            BOOL inactive = [[w valueForKey:@"allowsCursorRectsWhenInactive"] boolValue];
            [w setValue:@YES forKey:@"allowsCursorRectsWhenInactive"];
            [w resetCursorRects];
            [NSCursor.arrowCursor set];
            ((void (*)(id, SEL, NSPoint))[w methodForSelector:choose])(w, choose, p);
            appkit = cursorName(NSCursor.currentCursor);
            [NSCursor.arrowCursor set];
            [w setValue:@(inactive) forKey:@"allowsCursorRectsWhenInactive"];
        }
        // The window's own cursor rects as they were before: asked for again by AppKit.
        [w invalidateCursorRectsForView:root];
        return @{ @"ok": @YES, @"update": update ?: [NSNull null], @"rects": at, @"hit": hit ? shortClass(hit) : [NSNull null],
                  @"area": area ? NSStringFromClass([area.owner class]) ?: @"?" : [NSNull null], @"appkit": appkit ?: [NSNull null] };
    }
    if ([op isEqualToString:@"move"] || [op isEqualToString:@"drag"]) {
        CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
        NSPoint p = NSMakePoint([req[@"x"] doubleValue], H - [req[@"y"] doubleValue]);
        double t0 = now();
        if ([op isEqualToString:@"move"]) {
            // The pointer's tracking areas told as the window server tells them when the pointer moves (it moves no
            // pointer off every screen): each area it left its exit, each it came into its entry, each under it that
            // follows moves its move, in the window's views as drawn.
            double ts = [NSProcessInfo processInfo].systemUptime;
            NSEvent *mv = [NSEvent mouseEventWithType:NSEventTypeMouseMoved location:p modifierFlags:0 timestamp:ts windowNumber:w.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0];
            NSEvent *in = [NSEvent enterExitEventWithType:NSEventTypeMouseEntered location:p modifierFlags:0 timestamp:ts windowNumber:w.windowNumber context:nil eventNumber:0 trackingNumber:0 userData:NULL];
            NSEvent *out = [NSEvent enterExitEventWithType:NSEventTypeMouseExited location:p modifierFlags:0 timestamp:ts windowNumber:w.windowNumber context:nil eventNumber:0 trackingNumber:0 userData:NULL];
            NSHashTable *now = [NSHashTable weakObjectsHashTable];
            NSMutableArray *order = [NSMutableArray array];
            NSView *root = w.contentView.superview ?: w.contentView;
            __block void (^collect)(NSView *) = nil;
            void (^body)(NSView *) = ^(NSView *v) {
                if (v.isHiddenOrHasHiddenAncestor) return;
                NSPoint lp = [v convertPoint:p fromView:nil];
                for (NSTrackingArea *a in v.trackingAreas) {
                    NSRect r = (a.options & NSTrackingInVisibleRect) ? v.visibleRect : a.rect;
                    if (NSPointInRect(lp, r) && ![now containsObject:a]) { [now addObject:a]; [order addObject:a]; }
                }
                for (NSView *k in v.subviews) collect(k);
            };
            collect = body;
            collect(root);
            collect = nil;
            for (NSTrackingArea *a in pointerAreas.allObjects) {
                if ([now containsObject:a] || !(a.options & NSTrackingMouseEnteredAndExited)) continue;
                id o = a.owner;
                if ([o respondsToSelector:@selector(mouseExited:)]) [o mouseExited:out];
            }
            for (NSTrackingArea *a in order) {
                id o = a.owner;
                if (![pointerAreas containsObject:a] && (a.options & NSTrackingMouseEnteredAndExited) && [o respondsToSelector:@selector(mouseEntered:)]) [o mouseEntered:in];
                if ((a.options & NSTrackingMouseMoved) && [o respondsToSelector:@selector(mouseMoved:)]) [o mouseMoved:mv];
            }
            pointerAreas = now;
            NSMutableArray *owners = [NSMutableArray array];
            for (NSTrackingArea *a in order) [owners addObject:NSStringFromClass([a.owner class]) ?: @"?"];
            NSMutableDictionary *r = [timedUntil(req, w, t0) mutableCopy];
            r[@"areas"] = owners;
            return r;
        } else {
            NSPoint q = NSMakePoint([req[@"x2"] doubleValue], H - [req[@"y2"] doubleValue]);
            NSInteger steps = req[@"steps"] ? [req[@"steps"] integerValue] : 8;
            // Words dragged over in a window that is not key: their text view takes the keyboard first, as a press
            // in the key window gives it (so Cmd+C after it reaches the words he selected).
            NSView *root0 = w.contentView.superview ?: w.contentView;
            NSView *hit0 = [root0 hitTest:[root0.superview ?: root0 convertPoint:p fromView:nil]];
            for (NSView *x = hit0; x; x = x.superview) {
                if ([x isKindOfClass:[NSTextView class]] && ((NSTextView *)x).isSelectable && !((NSTextView *)x).isFieldEditor) {
                    if (w.firstResponder != x) [w makeFirstResponder:x];
                    break;
                }
            }
            double ts = [NSProcessInfo processInfo].systemUptime;
            [NSApp postEvent:[NSEvent mouseEventWithType:NSEventTypeLeftMouseDown location:p modifierFlags:0 timestamp:ts windowNumber:w.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1] atStart:NO];
            for (NSInteger k = 1; k <= steps; k++) {
                NSPoint m = NSMakePoint(p.x + (q.x - p.x) * k / steps, p.y + (q.y - p.y) * k / steps);
                [NSApp postEvent:[NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged location:m modifierFlags:0 timestamp:ts + 0.02 * k windowNumber:w.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1] atStart:NO];
            }
            [NSApp postEvent:[NSEvent mouseEventWithType:NSEventTypeLeftMouseUp location:q modifierFlags:0 timestamp:ts + 0.02 * (steps + 1) windowNumber:w.windowNumber context:nil eventNumber:0 clickCount:1 pressure:0] atStart:NO];
        }
        return timedUntil(req, w, t0);
    }
    if ([op isEqualToString:@"key"]) {
        NSEventModifierFlags f = modsOf(req[@"mods"]);
        double t0 = now();
        NSEvent *down = keyEvent(w, NSEventTypeKeyDown, req[@"key"], f);
        // A key with Command or Control: its key equivalent first, the window's then the menu bar's, as AppKit does
        // for the app in front (off every screen the app is never in front, and AppKit gives an app not in front no
        // menu key equivalents); a key nobody takes goes on to the view with the keyboard.
        BOOL taken = NO;
        NSString *byMenu = nil;
        if (f & (NSEventModifierFlagCommand | NSEventModifierFlagControl)) {
            taken = [w performKeyEquivalent:down];
            // An item sent to the first responder (Paste, Copy, Select All) in a window that is not key: through the
            // window's responders first, as AppKit sends it for the key window; the menu bar's own route sends it to
            // the key window's, which an app not in front has none of (it says it took the key and nothing happens).
            if (!taken && !w.isKeyWindow) {
                NSMenuItem *i = menuItemFor(NSApp.mainMenu, down.charactersIgnoringModifiers, f);
                id to = i && !i.target ? menuTarget(i, w) : nil;
                BOOL may = to && (![to respondsToSelector:@selector(validateMenuItem:)] || [to validateMenuItem:i]);
                if (may) { taken = [NSApp sendAction:i.action to:to from:i]; if (taken) byMenu = i.title; }
            }
            if (!taken) { [NSApp.mainMenu update]; taken = [NSApp.mainMenu performKeyEquivalent:down]; }
            // Not taken in a window that is not key: the menu bar's item for this key, checked and run as for the key
            // window (its responder chain asked whether it may, then sent the action).
            if (!taken && !w.isKeyWindow) {
                NSMenuItem *i = menuItemFor(NSApp.mainMenu, down.charactersIgnoringModifiers, f);
                id to = i ? menuTarget(i, w) : nil;
                BOOL may = to && (![to respondsToSelector:@selector(validateMenuItem:)] || [to validateMenuItem:i]);
                if (may) { taken = [NSApp sendAction:i.action to:to from:i]; if (taken) byMenu = i.title; }
            }
        }
        if (!taken) {
            [NSApp postEvent:down atStart:NO];
            [NSApp postEvent:keyEvent(w, NSEventTypeKeyUp, req[@"key"], f) atStart:NO];
        }
        NSMutableDictionary *r = [timedUntil(req, w, t0) mutableCopy];
        r[@"equivalent"] = @(taken);
        // Whether his window was the key one: a key the app missed in a window that was not key is the check's failure.
        r[@"keyWindow"] = @(w.isKeyWindow);
        if (byMenu) r[@"menuByCheck"] = byMenu;
        return r;
    }
    if ([op isEqualToString:@"type"]) {
        NSString *text = req[@"text"];
        NSMutableArray *ms = [NSMutableArray array];
        double settle = req[@"settleMs"] ? [req[@"settleMs"] doubleValue] / 1000 : 0;
        for (NSUInteger i = 0; i < text.length; i++) {
            NSString *ch = [text substringWithRange:NSMakeRange(i, 1)];
            id fr0 = w.firstResponder;
            NSString *before = [fr0 isKindOfClass:[NSTextView class]] ? [((NSTextView *)fr0).string copy] : @"";
            double t0 = now();
            [NSApp postEvent:keyEvent(w, NSEventTypeKeyDown, ch, 0) atStart:NO];
            [NSApp postEvent:keyEvent(w, NSEventTypeKeyUp, ch, 0) atStart:NO];
            // Shown: the box with the keyboard has one more character, drawn.
            pump(1, ^BOOL {
                id fr = w.firstResponder;
                return [fr isKindOfClass:[NSTextView class]] && ((NSTextView *)fr).string.length > before.length;
            });
            [ms addObject:@(finishDraw(w, t0))];
            if (settle > 0) pump(settle, nil);
        }
        id fr = w.firstResponder;
        return @{ @"ok": @YES, @"ms": ms, @"words": [fr isKindOfClass:[NSTextView class]] ? ((NSTextView *)fr).string : [NSNull null] };
    }
    if ([op isEqualToString:@"scroll"]) {
        CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
        NSPoint p = NSMakePoint([req[@"x"] doubleValue], H - [req[@"y"] doubleValue]);
        NSPoint g = [w convertPointToScreen:p];
        CGFloat primary = NSScreen.screens.firstObject.frame.size.height;
        int lines = [req[@"dy"] intValue];
        double t0 = now();
        for (int i = 0; i < abs(lines); i++) {
            CGEventRef ce = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitLine, 1, lines > 0 ? -1 : 1);
            // A wheel event made here has no window: its place is read as the window's own point (where the window
            // server would have put a wheel over the window at p).
            CGEventSetLocation(ce, CGPointMake(p.x, primary - p.y));
            NSEvent *e = [NSEvent eventWithCGEvent:ce];
            if (e.window && e.window != w) { CGEventSetLocation(ce, CGPointMake(g.x, primary - g.y)); e = [NSEvent eventWithCGEvent:ce]; }
            CFRelease(ce);
            if (e) [w sendEvent:e];
            pump(0.016, nil);
        }
        return timedUntil(req, w, t0);
    }
    if ([op isEqualToString:@"menu"]) {
        // The menu the app opened last: its items; with `pick`, that item run as a click on it runs it.
        NSMenu *m = lastMenu;
        if ([req[@"clear"] boolValue]) { lastMenu = nil; return @{ @"ok": @YES }; }
        if (!m) return @{ @"ok": @NO, @"items": @[] };
        NSArray *items = menuItems(m);
        NSString *pick = req[@"pick"];
        if (pick) {
            NSMenu *in = m;
            NSArray *path = [pick componentsSeparatedByString:@">"];
            for (NSUInteger k = 0; k < path.count; k++) {
                NSInteger i = [in indexOfItemWithTitle:path[k]];
                if (i < 0) return @{ @"ok": @NO, @"items": items, @"error": [NSString stringWithFormat:@"no item %@", path[k]] };
                if (k == path.count - 1) {
                    lastMenu = nil;
                    double t0 = now();
                    [in performActionForItemAtIndex:i];
                    NSMutableDictionary *r = [timedUntil(req, w, t0) mutableCopy];
                    r[@"items"] = items;
                    return r;
                }
                in = [in itemAtIndex:i].submenu;
            }
        }
        return @{ @"ok": @YES, @"items": items };
    }
    if ([op isEqualToString:@"popover"]) {
        // The popover the app asked for last (kept here, never shown off the window): the words of its views.
        NSPopover *p = lastPopover;
        if ([req[@"clear"] boolValue]) { lastPopover = nil; return @{ @"ok": @YES }; }
        if (!p) return @{ @"ok": @NO, @"words": @[] };
        NSView *v = p.contentViewController.view;
        [v layoutSubtreeIfNeeded];
        NSMutableArray *words = [NSMutableArray array];
        NSMutableArray *stack = [NSMutableArray arrayWithObject:v];
        while (stack.count) {
            NSView *x = stack.firstObject; [stack removeObjectAtIndex:0];
            if (x.isHidden) continue;
            NSString *t = wordsOf(x);
            if (t) [words addObject:t];
            [stack addObjectsFromArray:x.subviews];
        }
        return @{ @"ok": @YES, @"words": words };
    }
    if ([op isEqualToString:@"alerts"]) {
        NSArray *a = [alerts copy];
        if ([req[@"clear"] boolValue]) [alerts removeAllObjects];
        return @{ @"ok": @YES, @"alerts": a };
    }
    if ([op isEqualToString:@"pasteboard"] && [req[@"read"] boolValue]) {
        NSPasteboard *pb = [NSPasteboard generalPasteboard];
        NSString *str = [pb stringForType:NSPasteboardTypeString];
        return @{ @"ok": @YES, @"own": @(pb == flowBoard), @"text": str ?: [NSNull null], @"changes": @(pb.changeCount), @"types": pb.types ?: @[] };
    }
    if ([op isEqualToString:@"pasteboard"]) {
        NSPasteboard *pb = [NSPasteboard generalPasteboard];
        [pb clearContents];
        NSMutableArray *objs = [NSMutableArray array];
        for (NSString *f in req[@"files"] ?: @[]) [objs addObject:[NSURL fileURLWithPath:f]];
        if (req[@"text"]) [objs addObject:req[@"text"]];
        BOOL ok = objs.count == 0 || [pb writeObjects:objs];
        return @{ @"ok": @(ok), @"own": @(pb == flowBoard), @"types": pb.types ?: @[] };
    }
    if ([op isEqualToString:@"keywin"]) {
        // The window he works in is the key one (off every screen the app is never made active: that would take the
        // keyboard from the person's own screen). Key status only, inside the app.
        [w makeKeyWindow];
        [w makeMainWindow];
        pump(0.05, nil);
        return @{ @"ok": @(NSApp.keyWindow == w), @"key": @(w.isKeyWindow), @"appKey": @(NSApp.keyWindow.windowNumber) };
    }
    if ([op isEqualToString:@"count"]) {
        // How many views say what a condition looks for, counted as {count:} counts them (the number a press then waits for).
        NSString *re = req[@"re"];
        NSRegularExpression *rx = [NSRegularExpression regularExpressionWithPattern:re options:0 error:nil];
        NodeTest test = ^BOOL(NSView *v, NSString *t) { return rx && [rx firstMatchInString:t options:0 range:NSMakeRange(0, t.length)] != nil; };
        NSView *root = w.contentView.superview ?: w.contentView;
        NSInteger n = 0;
        anywhere = [req[@"anywhere"] boolValue];
        anyNode(root, w, NULL, test, &n);
        anywhere = NO;
        return @{ @"ok": @YES, @"n": @(n) };
    }
    if ([op isEqualToString:@"wait"]) { double t0 = now(); return timedUntil(req, w, t0); }
    if ([op isEqualToString:@"pump"]) { pump([req[@"ms"] doubleValue] / 1000, nil); [w displayIfNeeded]; return @{ @"ok": @YES }; }
    if ([op isEqualToString:@"focus"]) {
        id fr = w.firstResponder;
        if (![fr isKindOfClass:[NSTextView class]]) return @{ @"ok": @YES, @"responder": fr ? NSStringFromClass([fr class]) : @"", @"keyWindow": @(w.isKeyWindow) };
        NSTextView *tv = fr;
        NSRange s = tv.selectedRange, m = tv.markedRange;
        NSView *field = [tv.delegate isKindOfClass:[NSView class]] ? (NSView *)tv.delegate : tv;
        NSRect r = placeOf(field, w);
        return @{ @"ok": @YES, @"responder": NSStringFromClass([fr class]), @"field": shortClass(field), @"words": tv.string, @"sel": @[@(s.location), @(s.length)],
                  @"marked": m.location == NSNotFound ? [NSNull null] : @[@(m.location), @(m.length)], @"x": @(r.origin.x), @"y": @(r.origin.y), @"w": @(r.size.width), @"h": @(r.size.height),
                  @"inSight": @(inSight(field, w)) };
    }
    if ([op isEqualToString:@"size"]) {
        [w setContentSize:NSMakeSize([req[@"w"] doubleValue], [req[@"h"] doubleValue])];
        pump(0.3, nil);
        return @{ @"ok": @YES, @"w": @(w.frame.size.width), @"h": @(w.frame.size.height) };
    }
    if ([op isEqualToString:@"appearance"]) {
        NSApp.appearance = [NSAppearance appearanceNamed:[req[@"dark"] boolValue] ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
        pump(0.3, nil);
        return @{ @"ok": @YES };
    }
    if ([op isEqualToString:@"glyphs"]) {
        // The rect asked, in the window's own coordinates (bottom-left).
        CGFloat H = w.contentView.superview ? w.contentView.superview.frame.size.height : w.frame.size.height;
        NSRect want = NSMakeRect([req[@"x"] doubleValue], H - [req[@"y"] doubleValue] - [req[@"h"] doubleValue], [req[@"w"] doubleValue], [req[@"h"] doubleValue]);
        NSMutableArray *out = [NSMutableArray array];
        NSCharacterSet *blank = [NSCharacterSet whitespaceAndNewlineCharacterSet];
        __block void (^visit)(NSView *) = nil;
        void (^body)(NSView *) = ^(NSView *v) {
            if (v.isHiddenOrHasHiddenAncestor) return;
            if ([v isKindOfClass:[NSTextView class]]) {
                NSTextView *tv = (NSTextView *)v;
                // Asking a TextKit 2 view for its layout manager would turn it to TextKit 1: such a view is left alone.
                if (tv.textLayoutManager == nil && inSight(tv, w)) {
                    NSRect shown = NSIntersectionRect(shownRect(tv, w), want);
                    NSLayoutManager *lm = tv.layoutManager;
                    NSTextContainer *tc = tv.textContainer;
                    NSString *str = tv.string;
                    if (!NSIsEmptyRect(shown) && lm && tc && str.length) {
                        NSPoint o = tv.textContainerOrigin;
                        NSRect inTv = [tv convertRect:shown fromView:nil];
                        NSRange gr = [lm glyphRangeForBoundingRect:NSOffsetRect(inTv, -o.x, -o.y) inTextContainer:tc];
                        for (NSUInteger g = gr.location; g < NSMaxRange(gr); g++) {
                            NSUInteger ci = [lm characterIndexForGlyphAtIndex:g];
                            if (ci >= str.length) continue;
                            unichar ch = [str characterAtIndex:ci];
                            if ([blank characterIsMember:ch] || ch == 0x2028 || ch == 0x2029) continue;
                            if ([lm notShownAttributeForGlyphAtIndex:g]) continue;
                            NSRect gRect = NSOffsetRect([lm boundingRectForGlyphRange:NSMakeRange(g, 1) inTextContainer:tc], o.x, o.y);
                            NSRect inW = [tv convertRect:gRect toView:nil];
                            if (!NSIntersectsRect(inW, shown)) continue;
                            [out addObject:@{ @"x": @(inW.origin.x), @"y": @(H - NSMaxY(inW)), @"w": @(inW.size.width), @"h": @(inW.size.height),
                                              @"c": [NSString stringWithCharacters:&ch length:1], @"i": @(ci), @"view": shortClass(tv) }];
                        }
                    }
                }
            }
            for (NSView *k in v.subviews) visit(k);
        };
        visit = body;
        visit(w.contentView.superview ?: w.contentView);
        visit = nil;
        return @{ @"ok": @YES, @"glyphs": out };
    }
    if ([op isEqualToString:@"shot"] || [op isEqualToString:@"sample"]) {
        [w displayIfNeeded];
        [CATransaction flush];
        CGImageRef img = windowImage(w);
        if (!img) return @{ @"ok": @NO, @"error": @"no picture" };
        CGFloat k = (CGFloat)CGImageGetWidth(img) / w.frame.size.width;
        CGImageRef part = img;
        if (req[@"w"]) {
            CGRect r = CGRectMake([req[@"x"] doubleValue] * k, [req[@"y"] doubleValue] * k, [req[@"w"] doubleValue] * k, [req[@"h"] doubleValue] * k);
            part = CGImageCreateWithImageInRect(img, CGRectIntegral(r));
        }
        NSDictionary *res;
        if ([op isEqualToString:@"shot"]) {
            NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:part];
            NSData *d = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            BOOL ok = [d writeToFile:req[@"path"] atomically:YES];
            res = @{ @"ok": @(ok), @"scale": @(k) };
        } else {
            size_t pw = CGImageGetWidth(part), ph = CGImageGetHeight(part);
            uint8_t *px = calloc(pw * ph * 4, 1);
            CGColorSpaceRef cs = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
            CGContextRef ctx = CGBitmapContextCreate(px, pw, ph, 8, pw * 4, cs, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
            CGContextDrawImage(ctx, CGRectMake(0, 0, pw, ph), part);
            double sum[3] = {0, 0, 0};
            size_t n = pw * ph;
            NSMutableDictionary *hist = [NSMutableDictionary dictionary];
            for (size_t i = 0; i < n; i++) {
                for (int c = 0; c < 3; c++) sum[c] += px[i * 4 + c];
                NSString *key = [NSString stringWithFormat:@"#%02x%02x%02x", px[i * 4] & 0xf0, px[i * 4 + 1] & 0xf0, px[i * 4 + 2] & 0xf0];
                hist[key] = @([hist[key] integerValue] + 1);
            }
            NSArray *top = [[hist keysSortedByValueUsingComparator:^NSComparisonResult(id a, id b) { return [b compare:a]; }] subarrayWithRange:NSMakeRange(0, MIN((NSUInteger)4, hist.count))];
            NSMutableArray *tops = [NSMutableArray array];
            for (NSString *t in top) [tops addObject:@[t, @([hist[t] doubleValue] / MAX((double)n, 1))]];
            res = @{ @"ok": @YES, @"mean": n ? [NSString stringWithFormat:@"#%02x%02x%02x", (int)(sum[0] / n), (int)(sum[1] / n), (int)(sum[2] / n)] : @"", @"top": tops, @"colours": @(hist.count) };
            CGContextRelease(ctx);
            CGColorSpaceRelease(cs);
            free(px);
        }
        if (part != img) CGImageRelease(part);
        CGImageRelease(img);
        return res;
    }
    return @{ @"ok": @NO, @"error": [NSString stringWithFormat:@"unknown op %@", op] };
}

@implementation FlowDriver

+ (void)load {
    const char *s = getenv("FLOW_DRIVER_SOCK");
    // Never handed on to what the app starts (its daemon, its hub, a shell).
    unsetenv("DYLD_INSERT_LIBRARIES");
    if (!s) return;
    const char *me = getprogname();
    if (strcmp(me, "Ravenry") != 0 && strcmp(me, "RavenryMac") != 0) return;
    sockPath = [NSString stringWithUTF8String:s];
    unsetenv("FLOW_DRIVER_SOCK");
    alerts = [NSMutableArray array];
    swap([NSMenu class], @selector(popUpMenuPositioningItem:atLocation:inView:), @selector(flow_popUpMenuPositioningItem:atLocation:inView:), NO);
    swap([NSMenu class], @selector(popUpContextMenu:withEvent:forView:), @selector(flow_popUpContextMenu:withEvent:forView:), YES);
    swap([NSMenu class], @selector(popUpContextMenu:withEvent:forView:withFont:), @selector(flow_popUpContextMenu:withEvent:forView:withFont:), YES);
    swap([NSAlert class], @selector(runModal), @selector(flow_runModal), NO);
    swap([NSSavePanel class], @selector(runModal), @selector(flow_runModal), NO);
    swap([NSSavePanel class], @selector(beginSheetModalForWindow:completionHandler:), @selector(flow_beginSheetModalForWindow:completionHandler:), NO);
    swap([NSPopover class], @selector(showRelativeToRect:ofView:preferredEdge:), @selector(flow_showRelativeToRect:ofView:preferredEdge:), NO);
    swap([NSPasteboard class], @selector(generalPasteboard), @selector(flow_generalPasteboard), YES);
    swap([NSView class], @selector(addCursorRect:cursor:), @selector(flow_addCursorRect:cursor:), NO);
    [NSThread detachNewThreadSelector:@selector(serve) toTarget:self withObject:nil];
}

- (void)runOnMain {
    @try { self.resp = run(self.req); }
    @catch (NSException *e) { self.resp = @{ @"ok": @NO, @"error": [NSString stringWithFormat:@"%@: %@", e.name, e.reason] }; }
    dispatch_semaphore_signal(self.sem);
}

+ (void)serve {
    int fd = socket(AF_UNIX, SOCK_STREAM, 0);
    struct sockaddr_un a = { .sun_family = AF_UNIX };
    strlcpy(a.sun_path, sockPath.fileSystemRepresentation, sizeof(a.sun_path));
    unlink(a.sun_path);
    if (bind(fd, (struct sockaddr *)&a, sizeof(a)) != 0 || listen(fd, 4) != 0) { NSLog(@"FlowDriver: cannot listen on %@", sockPath); return; }
    for (;;) {
        int c = accept(fd, NULL, NULL);
        if (c < 0) continue;
        NSMutableData *buf = [NSMutableData data];
        char chunk[65536];
        for (;;) {
            ssize_t n = read(c, chunk, sizeof(chunk));
            if (n <= 0) break;
            [buf appendBytes:chunk length:n];
            for (;;) {
                const char *b = buf.bytes;
                const char *nl = memchr(b, '\n', buf.length);
                if (!nl) break;
                NSData *line = [buf subdataWithRange:NSMakeRange(0, nl - b)];
                [buf replaceBytesInRange:NSMakeRange(0, nl - b + 1) withBytes:NULL length:0];
                NSDictionary *req = [NSJSONSerialization JSONObjectWithData:line options:0 error:nil];
                FlowDriver *d = [FlowDriver new];
                d.req = req ?: @{ @"op": @"bad" };
                d.sem = dispatch_semaphore_create(0);
                [d performSelectorOnMainThread:@selector(runOnMain) withObject:nil waitUntilDone:NO modes:@[NSRunLoopCommonModes]];
                dispatch_semaphore_wait(d.sem, DISPATCH_TIME_FOREVER);
                NSMutableDictionary *resp = [d.resp mutableCopy];
                if (req[@"id"]) resp[@"id"] = req[@"id"];
                NSData *out = [NSJSONSerialization dataWithJSONObject:resp options:0 error:nil];
                if (!out) out = [@"{\"ok\":false,\"error\":\"unserializable\"}" dataUsingEncoding:NSUTF8StringEncoding];
                write(c, out.bytes, out.length);
                write(c, "\n", 1);
            }
        }
        close(c);
    }
}

@end
