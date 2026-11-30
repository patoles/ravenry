package dev.ravenry.app

import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.animation.PathInterpolator
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.PathParser
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max

/**
 * The launch (docs/PHONE.md, The launch; the approved Ink, variant A). On a
 * cold start the system's splash plays the Ink (res/drawable/ink_splash.xml,
 * tools/ink-avd.mjs) for its 1 s while the app connects; then this view holds
 * the splash's last frame, exactly where the splash drew it, until the board
 * has drawn its top bar (board.js says where the bar's mark is: ready()), and
 * flies the mark on an arc to the bar's mark while the board is revealed from
 * that point (a soft-edged circle). When the Mac takes longer: the same
 * drawing, "Reaching your Mac..." after 1.4 s, the eye breathing; when it
 * gives up, the reason words with Try again. With the phone's animations
 * off, the still mark and the board at once; Android 8 to 11 show the still
 * mark (the window's background) and the exit still plays.
 *
 * A hot start (the activity and its board still there) has none of it. A
 * warm start (the process lives, but the activity was rebuilt: Android
 * closed it in the background, or the page's renderer was killed) loads the
 * board afresh: the still mark holds until the board has drawn (the same
 * words after 1.4 s), then fades in 150 ms over it; never an empty window.
 *
 * It never stays on "Reaching your Mac...": a board whose top bar has no
 * mark (Pages, a page, Search, a session's Trace or Live, Talk, a proof, a
 * call alone) says it has drawn all the same (ready with `mark: false`) and
 * the hold fades with no flight; and 12 s after the hold last began to say
 * "Reaching your Mac..." (the launch, Try again, the Mac answering again)
 * with no word from the board, it ends on the board as it is when the Mac
 * answers, or says why with Try again when it does not. It waited for a
 * mark only the home bars draw, held over a board that was there, and its
 * one 12 s give-up said "Your Mac didn't answer" over it, then Try again
 * went back to "Reaching your Mac..." for good (2026-11-30).
 */
class InkLaunch private constructor(
    private val activity: Activity,
    private val web: WebView,
    private val retry: () -> Unit,
    private val why: () -> String,
    /** Scan the code again: the pairing screen over the board, Back to here. */
    private val pairAgain: () -> Unit,
    /** Whether the Mac answers now (the connection watch is up). */
    private val macUp: () -> Boolean,
    /** The launch's start: the process's on a cold start (the system shows the splash as it starts it), the activity's on a warm one. */
    private val start: Long,
    /** A warm start: the board was there a moment ago, so it comes back with a short fade, not the mark's flight. */
    private val warm: Boolean = false,
) {
    /** For the page's hello: "cold", "warm", or "ink" (Android 13's shader, which lands on its own clock: the page says where its bar's mark is at once). */
    val kind: String get() = if (warm) "warm" else if (shader != null) "ink" else "cold"

    private val animationsOff = Settings.Global.getFloat(activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    private var hold: HoldView? = null
        private set
    private var target: JSONObject? = null
    private var splashDone = false
    private var exiting = false

    /** The board drew its top bar: where its mark is (CSS px in the page, and the page's dpr), or `mark: false` for a bar with none. */
    fun ready(o: JSONObject) {
        if (target != null) return
        target = o
        val mark = o.optBoolean("mark", true)
        Log.i(TAG, "board ready at ${SystemClock.uptimeMillis() - start} ms${if (mark) "" else " (its bar has no mark: no flight)"}")
        endWatch(if (mark) "the board drew" else "the board drew, no mark")
        hold?.settle()
        // The page says its bar is laid out; the WebView may not have that frame to draw yet (a new WebView, or one
        // brought back, composites its first frame well after: 1.6 s of the window's colour on the emulator once the
        // hold had gone on the page's word). The hold goes when the board's frame is there to draw.
        whenDrawn {
            val sh = shader
            if (sh != null && sh.running) { if (mark) landShader(sh, o) else sh.finish("no mark"); return@whenDrawn }
            if (splashDone) exit()
        }
    }

    /** The activity is going (rebuilt over a renderer that is gone, or closed): its watch never trips after it. */
    fun dispose() { watch?.let { hold?.removeCallbacks(it) }; watch = null }

    /** True while the hold is over the board (the launch, or a return to a board that must load again). */
    val holding: Boolean get() = hold != null

    /** Runs [go] once the WebView has the page's frame of now to draw (its visual state), or after DRAWN_MS at most. */
    private fun whenDrawn(go: () -> Unit) {
        var done = false
        val asked = SystemClock.uptimeMillis()
        val once = Runnable { if (!done) { done = true; go() } }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.VISUAL_STATE_CALLBACK)) {
            WebViewCompat.postVisualStateCallback(web, asked) { if (!done) Log.i(TAG, "the board's frame there to draw ${SystemClock.uptimeMillis() - asked} ms after its word"); once.run() }
            web.postDelayed({ if (!done) Log.i(TAG, "no frame from the board ${DRAWN_MS} ms after its word: on all the same"); once.run() }, DRAWN_MS)
        } else once.run()
    }

    /** The 12 s watch while the hold says "Reaching your Mac..." (armed again on Try again and when the Mac answers again). */
    private var watch: Runnable? = null

    /** The hold says "Reaching your Mac..." from now: 12 s on, the board, or why the Mac did not answer. */
    private fun arm() {
        val h = hold ?: return
        watch?.let { h.removeCallbacks(it) }
        val w = Runnable { if (watch != null) { watch = null; overdue() } }
        watch = w
        h.postDelayed(w, GIVE_UP_MS)
    }

    /** The board said it drew (with its bar's mark or without): the watch ends, never to trip over the board. */
    private fun endWatch(why: String) {
        val w = watch ?: return
        watch = null
        hold?.removeCallbacks(w)
        Log.i(TAG, "watch ended at ${SystemClock.uptimeMillis() - start} ms: $why")
    }

    /** 12 s of "Reaching your Mac..." with no word from the board. */
    private fun overdue() {
        if (exiting || hold == null || target != null) return
        val ms = SystemClock.uptimeMillis() - start
        if (!macUp()) { Log.i(TAG, "gave up at $ms ms"); unreached(why()); return }
        // The Mac answers but the board did not say it drew: the board as it is, never the words over it.
        Log.i(TAG, "held to $ms ms with the Mac answering and no word from the board: the board as it is")
        target = JSONObject().put("mark", false)
        val sh = shader
        if (sh != null && sh.running) { hold?.settle(); sh.finish("overdue"); return }
        splashDone = true
        exit()
    }

    /** The Mac did not answer: the reason words and Try again, in place of the hold's words. */
    fun unreached(words: String) {
        if (target != null) return
        gaveUp = true
        hold?.unreached(words)
    }

    private var gaveUp = false

    /** The Mac answers again while the hold said it did not: the board loads afresh (its first load may have failed). */
    fun answered() {
        if (hold == null || target != null || !gaveUp) return
        gaveUp = false
        hold?.reaching()
        web.reload()
        arm()
    }

    private fun attach(cx: Float, cy: Float, iconPx: Float) {
        if (hold != null) return
        val decor = activity.window.decorView as ViewGroup
        val h = HoldView(activity, cx, cy, iconPx, start, pairAgain) { gaveUp = false; retry(); web.reload(); arm() }
        decor.addView(h, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        hold = h
        // 12 s with no board: the board as it is when the Mac answers, else why, and Try again.
        arm()
    }

    /** The splash ended (or, on Android 8 to 11, the window's still mark is up): exit now if the board is ready. */
    private fun splashEnded() {
        splashDone = true
        // Holding from here: the eye breathes (from its full colour, as the splash left it).
        if (!animationsOff && target == null) hold?.breathe()
        Log.i(TAG, "splash ended at ${SystemClock.uptimeMillis() - start} ms")
        if (target != null) exit()
    }

    private fun exit() {
        val h = hold ?: return
        val t = target ?: return
        if (exiting) return
        exiting = true
        // Animations off: the board at once, a few frames on (the page's first composite, under the mark).
        if (animationsOff) { h.postOnAnimation { h.postOnAnimation { h.postOnAnimation { remove() } } }; return }
        // A warm start, or a bar with no mark to fly to: the hold fades over the board.
        if (warm || !t.optBoolean("mark", true)) {
            val how = if (warm) "warm" else "fade (no mark)"
            // No "Reaching your Mac..." coming up in the fade (its 1.4 s may fall inside it).
            h.settle()
            Log.i(TAG, "$how exit at ${SystemClock.uptimeMillis() - start} ms")
            h.fadeOut { remove(); Log.i(TAG, "$how exit done at ${SystemClock.uptimeMillis() - start} ms") }
            return
        }
        val loc = IntArray(2); web.getLocationInWindow(loc)
        val (m, box) = barMark(t, loc[0].toFloat(), loc[1].toFloat())
        val (tx, ty, ts) = m
        val dpr = t.optDouble("dpr", 1.0).toFloat()
        Log.i(TAG, "exit from ${h.cx},${h.cy} to $tx,$ty at ${SystemClock.uptimeMillis() - start} ms")
        h.exit(tx, ty, ts, box, 110f * dpr, web) { remove(); Log.i(TAG, "exit done at ${SystemClock.uptimeMillis() - start} ms") }
    }

    /** Android 13 and later: the Mac's Ink as a shader over the board (ShaderInk). */
    private var shader: ShaderInk? = null

    private fun landShader(sh: ShaderInk, t: JSONObject) {
        if (Build.VERSION.SDK_INT < 33) return
        val loc = IntArray(2); web.getLocationInWindow(loc)
        val (m, box) = barMark(t, loc[0].toFloat(), loc[1].toFloat())
        Log.i(TAG, "shader ink lands at ${m[0]},${m[1]}")
        sh.land(m[0], m[1], m[2], box)
    }

    /**
     * The shader ended (its end, or a touch): the board as it is; before the board said it is there, today's hold.
     * Too slow for this GPU ("slow", its first frames): today's version from the start, the vector Ink in the hold, then the hold and the flight.
     */
    private fun shaderEnded(why: String) {
        if (why == "slow") {
            Log.i(TAG, "launch path: today's (the shader too slow here)")
            val h = hold ?: return
            h.today()
            if (animationsOff) { splashEnded(); return }
            h.playInk { Log.i(TAG, "vector ink played at ${SystemClock.uptimeMillis() - start} ms"); splashEnded() }
            return
        }
        if (target != null) { Log.i(TAG, "shader ended ($why): the board as it is"); remove(); return }
        Log.i(TAG, "shader ended ($why) before the board: today's hold")
        hold?.paintHold()
        hold?.holding()
        splashEnded()
    }

    private fun remove() {
        val h = hold ?: return
        hold = null
        plainWindow(activity)
        (h.parent as? ViewGroup)?.removeView(h)
    }

    companion object {
        const val TAG = "RavenryInk"
        /** How long the hold says "Reaching your Mac..." before the board as it is, or why the Mac did not answer. */
        const val GIVE_UP_MS = 12_000L
        /** The longest the hold waits, once the page said its bar drew, for the WebView to have that frame (whenDrawn). */
        const val DRAWN_MS = 3_000L
        const val GC_X = 50.5f
        const val GC_Y = 58.5f
        /** dp per mark unit in the 288 dp splash icon (tools/ink-avd.mjs S). */
        const val S = 1.55f

        /**
         * The bar's mark in the window from the page's ink.ready (CSS px, dpr) and the WebView's place:
         * its glyph centre and px per glyph unit, and its box (x, y, w, h). A 26 px svg of viewBox 100,
         * its glyph at translate(4.77 -2.10) scale(0.8954).
         */
        internal fun barMark(t: JSONObject, webX: Float, webY: Float): Pair<FloatArray, FloatArray> {
            val dpr = t.optDouble("dpr", 1.0).toFloat()
            val x = t.optDouble("x").toFloat(); val y = t.optDouble("y").toFloat()
            val k = t.optDouble("w", 26.0).toFloat() / 100f
            val mark = floatArrayOf(webX + (x + k * (4.77f + 0.8954f * GC_X)) * dpr, webY + (y + k * (-2.10f + 0.8954f * GC_Y)) * dpr, k * 0.8954f * dpr)
            val box = floatArrayOf(webX + x * dpr, webY + y * dpr, t.optDouble("w").toFloat() * dpr, t.optDouble("h").toFloat() * dpr)
            return mark to box
        }

        /** The window's own colour from here (the launch theme's background is the still mark). */
        fun plainWindow(activity: Activity) = activity.window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(ContextCompat.getColor(activity, R.color.win)))

        /** Once per process: the splash's Ink plays on the cold start only. */
        @Volatile private var coldDone = false
        /** The board right after pairing: no launch (pairing was the app's first screen). */
        @Volatile private var afterPairing = false

        /** Another screen of the app came first (pairing): the board after it is no launch. */
        fun markWarm() { coldDone = true; afterPairing = true }

        /**
         * Back in front over a board that is not there to draw (its renderer ended in the background, or it gave no
         * frame on the way back): the still mark from this frame on, as a warm start holds it, "Reaching your Mac..."
         * after 1.4 s, until the board has drawn (ready: the page's word after a reload, or its frame at last), then
         * the same 150 ms fade. Never the window's colour alone, or black, in its place.
         */
        fun cover(activity: Activity, web: WebView, retry: () -> Unit, why: () -> String, pairAgain: () -> Unit = {}, macUp: () -> Boolean = { false }): InkLaunch {
            val ink = InkLaunch(activity, web, retry, why, pairAgain, macUp, SystemClock.uptimeMillis(), warm = true)
            Log.i(TAG, "back to a board that is not there: the still mark until the board has drawn")
            ink.attach(-1f, -1f, 288 * activity.resources.displayMetrics.density)
            ink.splashEnded()
            return ink
        }

        /**
         * Before the activity's first frame. Returns the launch on a cold start,
         * null otherwise (the splash then goes at the first frame).
         */
        fun begin(activity: Activity, content: View, web: WebView, retry: () -> Unit, why: () -> String, pairAgain: () -> Unit = {}, macUp: () -> Boolean = { false }): InkLaunch? {
            val cold = !coldDone
            coldDone = true
            if (!cold) {
                if (Build.VERSION.SDK_INT >= 31) activity.splashScreen.setOnExitAnimationListener { it.remove() }
                if (afterPairing) {
                    afterPairing = false
                    Log.i(TAG, "after pairing: no launch")
                    plainWindow(activity)
                    return null
                }
                // A warm start: the board loads afresh. The still mark (where the
                // window's own background and the system's splash draw it) until it has drawn.
                val ink = InkLaunch(activity, web, retry, why, pairAgain, macUp, SystemClock.uptimeMillis(), warm = true)
                Log.i(TAG, "warm start: the still mark until the board has drawn")
                ink.attach(-1f, -1f, 288 * activity.resources.displayMetrics.density)
                content.post { ink.splashEnded() }
                return ink
            }
            val ink = InkLaunch(activity, web, retry, why, pairAgain, macUp, android.os.Process.getStartUptimeMillis())
            Log.i(TAG, "cold start, api ${Build.VERSION.SDK_INT}, animations ${if (ink.animationsOff) "off" else "on"}")
            val density = activity.resources.displayMetrics.density
            // The hold is there from the app's first frame, under the splash
            // (centred, at the splash icon's 288 dp), so nothing blinks when the splash goes.
            ink.attach(-1f, -1f, 288 * density)
            if (Build.VERSION.SDK_INT >= 33 && !ink.animationsOff && content is ViewGroup) {
                // The splash is the window's colour only (values-v33): gone at the app's first frame, the ink starting from nothing.
                ink.hold?.clear()
                activity.splashScreen.setOnExitAnimationListener { v -> v.remove() }
                val sh = ShaderInk(activity, content, onHold = { ink.hold?.holding() }) { why -> ink.shaderEnded(why) }
                ink.shader = sh
                Log.i(TAG, "launch path: shader")
                sh.start()
                return ink
            }
            Log.i(TAG, "launch path: today's (${if (ink.animationsOff) "animations off" else "api ${Build.VERSION.SDK_INT}"})")
            if (Build.VERSION.SDK_INT >= 31) {
                // The splash stays while the Ink plays (800 ms, tools/ink-avd.mjs LEN), then exits into the hold.
                val until = ink.start + if (ink.animationsOff) 0 else 800
                content.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
                    override fun onPreDraw(): Boolean {
                        if (SystemClock.uptimeMillis() < until) { content.postInvalidateOnAnimation(); return false }
                        content.viewTreeObserver.removeOnPreDrawListener(this)
                        Log.i(TAG, "splash let go at ${SystemClock.uptimeMillis() - ink.start} ms")
                        return true
                    }
                })
                activity.splashScreen.setOnExitAnimationListener { v ->
                    // Exactly where the splash drew it: its icon view is the 192 dp
                    // circle, the 288 dp drawable drawn 1.5 times that (measured on a recording).
                    val icon = v.iconView
                    if (icon != null && icon.width > 0) {
                        val at = IntArray(2)
                        icon.getLocationInWindow(at)
                        ink.hold?.place(at[0] + icon.width / 2f, at[1] + icon.height / 2f, icon.width * 1.5f)
                    }
                    // Gone once the hold under it has drawn (two frames): never a frame with neither.
                    val h = ink.hold
                    if (h != null) h.postOnAnimation { h.postOnAnimation { v.remove() } } else v.remove()
                    ink.splashEnded()
                }
            } else {
                // Android 8 to 11: the window's background is the still mark, centred; the hold draws it in the same place.
                content.post { ink.splashEnded() }
            }
            return ink
        }
    }
}

/** The splash's last frame held, the hold's words, and the exit (drawn in this view, over the board). */
private class HoldView(context: Context, var cx: Float, var cy: Float, iconPx: Float, private val start: Long, private val pairAgain: () -> Unit, private val retry: () -> Unit) : FrameLayout(context) {
    private val win = ContextCompat.getColor(context, R.color.win)
    private val ink = ContextCompat.getColor(context, R.color.tx)
    private val eye = ContextCompat.getColor(context, R.color.work)
    private val body = PathParser.createPathFromPathData("M95 34 C89 28 82 24 75 23 C66 21 58 24 54 30 C50 36 46 40 40 46 C32 54 24 64 18 74 L6 92 L20 94 L28 84 C36 80 48 78 56 76 C68 72 76 62 76 52 C76 46 74 43 78 40 C84 37 90 36 95 34 Z")
    private val legs = PathParser.createPathFromPathData("M50 74 h5 v12 h-5 Z M60 72 h5 v14 h-5 Z M34 85 H86 a3 3 0 0 1 0 6 H34 a3 3 0 0 1 0 -6 Z")
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    /** The eye's glow at the hold's strength (InkGlow.HOLD), added to what is under it; its alpha scales it. */
    private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = RadialGradient(InkGlow.X, InkGlow.Y, InkGlow.REACH, InkGlow.colors(eye, InkGlow.HOLD), InkGlow.STOPS, Shader.TileMode.CLAMP)
        xfermode = PorterDuffXfermode(PorterDuff.Mode.ADD)
    }
    private val bg = Paint()
    /** px per mark unit now, and at the start (the splash's). */
    private var scale = iconPx / 288f * InkLaunch.S
    /** Centred in the view until the splash says where (cx < 0). */
    private var centred = cx < 0
    private var eyeAlpha = 1f
    private var glow = 0.18f
    private var hole = 0f
    private var feather = 1f
    private var holeX = 0f
    private var holeY = 0f
    private var cover: FloatArray? = null
    private var breath: ValueAnimator? = null
    private var frames = 0
    private var firstU = 0f
    /** Android 13+: the shader draws the launch; this view only holds the words (and Try again). */
    private var painting = true
    private var settled = false

    fun clear() { painting = false; isClickable = false; wordsOnHold = true; invalidate() }
    /** Android 13+: the words wait for the shader's hold (the raven formed, the board not there), not 1.4 s. */
    private var wordsOnHold = false
    fun holding() { if (!settled && isAttachedToWindow) { words.animate().alpha(1f).setDuration(300).start(); Log.i(InkLaunch.TAG, "hold words at ${SystemClock.uptimeMillis() - start} ms") } }
    fun paintHold() { painting = true; isClickable = true; invalidate() }
    /** The board is there: no "Reaching your Mac..." any more. */
    fun settle() { settled = true; words.animate().cancel(); words.animate().alpha(0f).setDuration(120).start() }
    /** Android 13+ with the shader too slow: today's hold from here (the words after 1.4 s from the launch, as today). */
    fun today() {
        painting = true; isClickable = true; wordsOnHold = false; invalidate()
        // Past 1.4 s already (the 1.4 s timer passed while the shader played): the words now.
        if (SystemClock.uptimeMillis() - start >= 1400 && !settled) holding()
    }
    /** The mark hidden while the vector Ink plays over this view in its place. */
    private var markHidden = false
    /** Today's vector Ink (the splash's ink_splash.xml, 288 dp centred as the splash draws it) here, then this view's still mark in its place. */
    fun playInk(done: () -> Unit) {
        val d = ContextCompat.getDrawable(context, R.drawable.ink_splash) as? android.graphics.drawable.Animatable
        if (d == null) { done(); return }
        val px = (288 * resources.displayMetrics.density).toInt()
        val v = android.widget.ImageView(context).apply { setImageDrawable(d as android.graphics.drawable.Drawable) }
        markHidden = true
        addView(v, LayoutParams(px, px, Gravity.CENTER))
        d.start()
        postDelayed({ markHidden = false; invalidate(); postOnAnimation { removeView(v); done() } }, 800)
    }
    private val words = TextView(context).apply {
        text = context.getString(R.string.reaching)
        setTextColor(ContextCompat.getColor(context, R.color.tx2))
        textSize = 16f
        gravity = Gravity.CENTER
        alpha = 0f
    }
    private val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL }

    init {
        setWillNotDraw(false)
        isClickable = true
        column.addView(words)
        val d = resources.displayMetrics.density
        addView(column, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = (max(0f, cy) + 104 * d).toInt(); leftMargin = (40 * d).toInt(); rightMargin = (40 * d).toInt() })
        // "Reaching your Mac..." only after 1.4 s from the launch.
        postDelayed({ if (hole == 0f && !settled && !wordsOnHold && isAttachedToWindow) { words.animate().alpha(1f).setDuration(300).start(); Log.i(InkLaunch.TAG, "hold words at ${SystemClock.uptimeMillis() - start} ms") } }, max(0L, 1400L - (SystemClock.uptimeMillis() - start)))
    }

    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) {
        super.onSizeChanged(w, h, ow, oh)
        if (centred) { cx = w / 2f; cy = h / 2f; moveWords() }
    }

    /** Where the splash drew the mark (its centre in the window, its 288 dp box in px). */
    fun place(x: Float, y: Float, iconPx: Float) {
        centred = false
        val at = IntArray(2); getLocationInWindow(at)
        cx = x - at[0]; cy = y - at[1]; scale = iconPx / 288f * InkLaunch.S
        moveWords(); invalidate()
    }

    private fun moveWords() {
        val lp = column.layoutParams as? LayoutParams ?: return
        lp.topMargin = (cy + 104 * resources.displayMetrics.density).toInt()
        column.layoutParams = lp
    }

    /** The eye breathing while it holds (1.8 s a breath). */
    fun breathe() {
        breath = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 1800; repeatCount = ValueAnimator.INFINITE; startDelay = 0
            addUpdateListener { val b = 0.62f + 0.38f * kotlin.math.cos(2 * Math.PI * (it.animatedValue as Float)).toFloat(); eyeAlpha = b; glow = 0.18f * b; invalidate() }
            start()
        }
    }

    fun reaching() {
        words.text = context.getString(R.string.reaching)
        while (column.childCount > 1) column.removeViewAt(1)
    }

    fun unreached(text: String) {
        words.text = text
        words.animate().alpha(1f).setDuration(200).start()
        if (column.childCount < 2) {
            val d = resources.displayMetrics.density
            // The board's blue pill (the mockup's Try again), not a stock button.
            val b = TextView(context).apply {
                setText(R.string.try_again)
                setTextColor(Color.WHITE)
                textSize = 15f
                typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                gravity = Gravity.CENTER
                minHeight = (44 * d).toInt()
                setPadding((22 * d).toInt(), 0, (22 * d).toInt(), 0)
                background = android.graphics.drawable.GradientDrawable().apply { cornerRadius = 22 * d; setColor(eye) }
                isClickable = true; isFocusable = true
                contentDescription = context.getString(R.string.try_again)
                setOnClickListener { words.text = context.getString(R.string.reaching); while (column.childCount > 1) column.removeViewAt(1); retry() }
            }
            column.addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = (22 * resources.displayMetrics.density).toInt() })
            // The way out when the Mac is not where this phone knows it: the
            // pairing screen (its Back comes back here). The same pill,
            // quiet: the pairing screen's Back outline, not a new look.
            val again = TextView(context).apply {
                setText(R.string.pair_again)
                setTextColor(ContextCompat.getColor(context, R.color.tx))
                textSize = 15f
                gravity = Gravity.CENTER
                minHeight = (44 * d).toInt()
                setPadding((22 * d).toInt(), 0, (22 * d).toInt(), 0)
                background = android.graphics.drawable.GradientDrawable().apply { cornerRadius = 22 * d; setColor(Color.TRANSPARENT); setStroke((1 * d).toInt().coerceAtLeast(1), ColorUtils.setAlphaComponent(ContextCompat.getColor(context, R.color.tx3), 102)) }
                isClickable = true; isFocusable = true
                contentDescription = context.getString(R.string.pair_again)
                setOnClickListener { pairAgain() }
            }
            column.addView(again, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = (12 * d).toInt() })
        }
    }

    /** A warm start's exit: the board under it, the hold fading in 150 ms (its first frame the board's own). */
    fun fadeOut(done: () -> Unit) {
        breath?.cancel()
        isClickable = false
        animate().alpha(0f).setDuration(150).withEndAction(done).start()
    }

    fun exit(tx: Float, ty: Float, ts: Float, box: FloatArray, feather: Float, web: WebView, done: () -> Unit) {
        breath?.cancel(); eyeAlpha = 1f
        words.animate().alpha(0f).setDuration(120).start()
        column.animate().alpha(0f).setDuration(120).start()
        isClickable = false
        val sx = cx; val sy = cy; val s0 = scale
        // The arc's control point, as the mockup's (250, 120) of 412 x 915.
        val qx = width * 250f / 412f; val qy = height * 120f / 915f
        val maxR = hypot(max(tx, width - tx), max(ty, height - ty)) + feather
        val reveal = PathInterpolator(0.4f, 0f, 0.2f, 1f)
        val fly = PathInterpolator(0.3f, 0f, 0.1f, 1f)
        this.feather = feather; holeX = tx; holeY = ty; cover = box
        // The first frames with the board showing through are the heavy ones
        // (the page composited at last): drawn first with the hole closed, so
        // the flight's clock starts once frames flow and none of it is skipped.
        hole = 0.5f
        invalidate()
        val anim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 350
            addUpdateListener {
                val u = it.animatedValue as Float
                if (frames == 0) firstU = u
                val k = fly.getInterpolation(u); val q = 1 - k
                cx = q * q * sx + 2 * q * k * qx + k * k * tx
                cy = q * q * sy + 2 * q * k * qy + k * k * ty
                scale = exp(ln(s0) + (ln(ts) - ln(s0)) * k)
                glow = 0.18f * (1 - u)
                hole = max(1f, maxR * reveal.getInterpolation(u))
                frames++
                invalidate()
            }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) { Log.i(InkLaunch.TAG, "exit: $frames frames (the first at ${"%.2f".format(firstU)}), the mark at ${cx.toInt()},${cy.toInt()} scale ${"%.2f".format(scale)} (target $tx,$ty scale ${"%.2f".format(ts)})"); done() }
            })
        }
        postOnAnimation { postOnAnimation { postOnAnimation { anim.start() } } }
    }

    override fun onDraw(c: Canvas) {
        if (!painting) return
        // The window's colour, with the board shown through a soft-edged circle while it exits.
        if (hole <= 0f) c.drawColor(win)
        else {
            val r = hole
            val inner = ((r - feather) / r).coerceIn(0f, 0.999f)
            bg.shader = RadialGradient(holeX, holeY, r, intArrayOf(Color.TRANSPARENT, Color.TRANSPARENT, win), floatArrayOf(0f, inner, 1f), Shader.TileMode.CLAMP)
            c.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bg)
            // The bar's own mark stays hidden until the flying one lands on it.
            cover?.let { b -> fill.shader = null; fill.color = win; fill.alpha = 255; c.drawRect(b[0] - 2, b[1] - 2, b[0] + b[2] + 2, b[1] + b[3] + 2, fill) }
        }
        if (markHidden) return
        c.save()
        c.translate(cx, cy); c.scale(scale, scale); c.translate(-InkLaunch.GC_X, -InkLaunch.GC_Y)
        fill.shader = null
        fill.color = ink; c.drawPath(body, fill); c.drawPath(legs, fill)
        // The eye's glow: light added around it (its colour summed with what is under it), fading from the eye's
        // edge to nothing. It was the eye's blue laid over the drawing at a low alpha in two hard discs, which
        // can only pull what is under it toward that blue: a navy disc over the dark window, past the head, and
        // a grey ring over the light one (2026-11-30). The same light as those discs, at their reach.
        if (glow > 0f) { glowPaint.alpha = (255 * (glow / InkGlow.HOLD)).toInt().coerceIn(0, 255); c.drawCircle(InkGlow.X, InkGlow.Y, InkGlow.REACH, glowPaint) }
        fill.color = eye
        fill.alpha = (255 * eyeAlpha).toInt(); c.drawCircle(InkGlow.X, InkGlow.Y, InkGlow.R, fill)
        c.restore()
    }
}

/**
 * The eye's glow (the hold's, and tools/ink-avd.mjs's for the splash and the still mark): light, added to
 * what is under it, from the eye's edge (R) to nothing at 2.3 times its radius (REACH), falling as the square
 * of the way out; at its strength g its alpha at the eye's edge is PEAK * g. PEAK gives it the light of the two
 * discs it replaces (0.45 g to 2.3 R and g to 1.5 R): the same sum over the area.
 */
internal object InkGlow {
    const val X = 65f
    const val Y = 32f
    const val R = 6.5f
    const val REACH = R * 2.3f
    /** Its strength while the mark holds (the breath scales it: 0.62 to 1). */
    const val HOLD = 0.18f
    const val PEAK = 2.68f
    private const val N = 8
    /** Where its stops are (0 at the centre, 1 at REACH): one at the eye's edge, then N more out to REACH. */
    val STOPS: FloatArray = FloatArray(N + 2) { i -> if (i == 0) 0f else (R + (REACH - R) * (i - 1) / N) / REACH }
    /** Its alpha at a stop of STOPS for strength g. */
    fun alphaAt(i: Int, g: Float): Float { val s = if (i == 0) 0f else (i - 1) / N.toFloat(); return (PEAK * g * (1 - s) * (1 - s)).coerceIn(0f, 1f) }
    fun colors(eye: Int, g: Float): IntArray = IntArray(STOPS.size) { ColorUtils.setAlphaComponent(eye, (255 * alphaAt(it, g)).toInt()) }
}
