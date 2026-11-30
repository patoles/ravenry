package dev.ravenry.app

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.Choreographer
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.FrameMetrics
import android.view.Window
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat

/**
 * The Mac's Ink on Android 13 and later (AGSL): the shader of the Mac app
 * (apps/macos Shaders.swift, inkBody), ported line for line, run as a
 * RenderEffect over the app's content (the board's WebView and its bar), so
 * its iChannel0 is the board itself, live, as it loads under the ink. 3.4 s:
 * pale ink gathers into the raven, its eye opens with one ripple, the mark
 * flies to the bar's mark while the board washes in from there.
 *
 * - It never holds the board: the board loads under it from the first frame;
 *   any touch ends it at once and goes on to the board.
 * - The bar's mark is where it lands (InkLaunch.ready). Until the board has
 *   said where, the clock stops at the raven formed (2.15 s), the eye's
 *   ripple and glow running on; the hold's words come as today.
 * - A GPU too weak for it (its first frames over BUDGET_MS each on the GPU,
 *   FrameMetrics): it ends at once with "slow" and InkLaunch plays today's
 *   version (the vector Ink, the hold, the flight) in its place.
 * - Colours are the window's own (win, tx, work), dark or light; in light the
 *   ink's aura and the eye's ripple are mixed in rather than added (added light
 *   on paper is nothing), the eye's glow added all the same (mixed in, it was a
 *   grey ring on the paper, darker than it).
 * - Its cost (inkcost): each pixel computes only what can show there. Where
 *   the ink's body, halo and glow cannot add EPS (a quarter of an 8-bit step)
 *   to it, by bounds on how far the swirl can carry a point and on the mark's
 *   box, the swirl's noise and the outline are skipped; the outline's edges
 *   are measured in chunks, a chunk no nearer than the nearest edge so far
 *   skipped; the wash's noise only along its front, the board only where it
 *   shows. The picture is the Mac port's within one 8-bit step. The log ends
 *   each run with the GPU's median and p90 over all its frames.
 */
@RequiresApi(33)
internal class ShaderInk(private val activity: Activity, private val content: ViewGroup, private val onHold: () -> Unit = {}, private val onEnd: (String) -> Unit) {
    private val shader = RuntimeShader(AGSL)
    private var t0 = -1L
    private var held = 0.0
    private var holdFrom = -1L
    private var landed = false
    private var done = false
    private var frames = 0
    private val freeze: Float? = if (BuildConfig.DEBUG) Settings.Global.getString(activity.contentResolver, "ravenry_ink_at")?.toFloatOrNull() else null
    /** The GPU time a frame may take (ms); a debug build reads `ravenry_ink_budget` so a test can make it trip. */
    private val budget: Double = (if (BuildConfig.DEBUG) Settings.Global.getString(activity.contentResolver, "ravenry_ink_budget")?.toDoubleOrNull() else null) ?: InkGuard.BUDGET_MS
    private val gpuMs = ArrayList<Double>()
    private val totalMs = ArrayList<Double>()
    private var judged = false
    private val metrics = Window.OnFrameMetricsAvailableListener { _, m, _ ->
        // Every frame of the run (the log's whole-run median and p90 at the end); the guard judges the first ones.
        if (done || frames == 0 || gpuMs.size >= InkGuard.KEEP) return@OnFrameMetricsAvailableListener
        gpuMs += m.getMetric(FrameMetrics.GPU_DURATION) / 1e6
        totalMs += m.getMetric(FrameMetrics.TOTAL_DURATION) / 1e6
        if (judged || gpuMs.size < InkGuard.SKIP + InkGuard.JUDGE) return@OnFrameMetricsAvailableListener
        judged = true
        val first = gpuMs.subList(InkGuard.SKIP, gpuMs.size).toList()
        val g = InkGuard.median(first); val tt = InkGuard.median(totalMs.subList(InkGuard.SKIP, totalMs.size).toList())
        val slow = InkGuard.tooSlow(first, budget)
        Log.i(InkLaunch.TAG, "shader ink: first frames ${"%.1f".format(g)} ms on the GPU, ${"%.1f".format(tt)} ms in all (budget $budget ms): ${if (slow) "too slow" else "fine"}")
        if (slow) activity.window.decorView.post { finish("slow") }
    }
    private var metricsOn = false
    private fun stopMetrics() { if (metricsOn) { metricsOn = false; runCatching { activity.window.removeOnFrameMetricsAvailableListener(metrics) } } }
    private val watcher = object : View(activity) {
        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(e: MotionEvent): Boolean { if (e.actionMasked == MotionEvent.ACTION_DOWN) finish("touch"); return false }
    }

    private var unit = 1f

    init {
        val d = activity.resources.displayMetrics.density
        val dark = (activity.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES
        fun rgb(id: Int) = ContextCompat.getColor(activity, id).let { floatArrayOf(Color.red(it) / 255f, Color.green(it) / 255f, Color.blue(it) / 255f) }
        shader.setFloatUniform("bg", rgb(R.color.win))
        shader.setFloatUniform("inkC", rgb(R.color.tx))
        shader.setFloatUniform("eyeC", rgb(R.color.work))
        shader.setFloatUniform("sheet", rgb(R.color.win))
        shader.setFloatUniform("dark", if (dark) 1f else 0f)
        shader.setFloatUniform("blurK", d / 2f)
        shader.setFloatUniform("edge", EDGES)
        shader.setFloatUniform("cbox", CBOX)
        shader.setFloatUniform("gbox", GBOX)
        shader.setFloatUniform("icon", -10000f, -10000f, 0f, 0f)
        shader.setFloatUniform("iHeld", 0f)
        unit = InkLaunch.S * d
    }

    fun start() {
        (activity.window.decorView as ViewGroup).addView(watcher, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        Log.i(InkLaunch.TAG, "shader ink: start${if (freeze != null) " (frozen at $freeze s)" else ""}")
        activity.window.addOnFrameMetricsAvailableListener(metrics, Handler(Looper.getMainLooper())); metricsOn = true
        Choreographer.getInstance().postFrameCallback(tick)
    }

    /** Where the bar's mark is, in the window (its glyph centre, px per glyph unit), and its box. */
    fun land(tx: Float, ty: Float, ts: Float, box: FloatArray) {
        val at = IntArray(2); content.getLocationInWindow(at)
        shader.setFloatUniform("markB", tx - at[0], ty - at[1], ts)
        shader.setFloatUniform("icon", box[0] - at[0] + box[2] / 2, box[1] - at[1] + box[3] / 2, box[2] / 2 + 2, 0f)
        landed = true
    }

    private val tick = object : Choreographer.FrameCallback {
        override fun doFrame(now: Long) {
            if (done) return
            if (t0 < 0) t0 = now
            val w = content.width.toFloat(); val h = content.height.toFloat()
            if (w < 2 || h < 2) { Choreographer.getInstance().postFrameCallback(this); return }
            var t = (now - t0) / 1e9 - held
            // Not yet told where the bar's mark is: the raven formed, holding (the eye's glow runs on).
            if (!landed && t >= HOLD_AT) {
                if (holdFrom < 0) { holdFrom = now; Log.i(InkLaunch.TAG, "shader ink: holding for the board"); onHold() }
                held = (now - t0) / 1e9 - HOLD_AT; t = HOLD_AT
            } else if (holdFrom >= 0) { Log.i(InkLaunch.TAG, "shader ink: held ${"%.0f".format(held * 1000)} ms"); holdFrom = -1 }
            freeze?.let { if (t > it) t = it.toDouble() }
            shader.setFloatUniform("iResolution", w, h)
            shader.setFloatUniform("iTime", t.toFloat())
            shader.setFloatUniform("iHeld", held.toFloat())
            shader.setFloatUniform("markA", w / 2, h / 2, unit)
            if (!landed) shader.setFloatUniform("markB", w / 2, h / 2, unit)
            content.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "iChannel0"))
            frames++
            if (t >= DURATION && freeze == null) { finish("done"); return }
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    val running get() = !done

    fun finish(why: String) {
        if (done) return
        done = true
        Choreographer.getInstance().removeFrameCallback(tick)
        stopMetrics()
        content.setRenderEffect(null)
        (watcher.parent as? ViewGroup)?.removeView(watcher)
        Log.i(InkLaunch.TAG, "shader ink: ended ($why) after $frames frames, ${"%.0f".format(if (t0 > 0) (System.nanoTime() - t0) / 1e6 else 0.0)} ms")
        Log.i(InkLaunch.TAG, "shader ink: the run on the GPU: ${InkGuard.runStats(gpuMs, totalMs)}")
        onEnd(why)
    }

    companion object {
        const val DURATION = 3.4
        const val HOLD_AT = 2.15

        /** The raven's body as a polygon, each curve in 8 pieces (Shaders.swift flatten(), the mockup's). */
        internal val POLY: FloatArray by lazy {
            val d = "M95 34 C89 28 82 24 75 23 C66 21 58 24 54 30 C50 36 46 40 40 46 C32 54 24 64 18 74 L6 92 L20 94 L28 84 C36 80 48 78 56 76 C68 72 76 62 76 52 C76 46 74 43 78 40 C84 37 90 36 95 34 Z"
            val toks = Regex("[MCLZ]|-?[0-9.]+").findAll(d).map { it.value }.toList()
            val pts = ArrayList<Float>()
            var i = 0; var cmd = ""; var ax = 0f; var ay = 0f
            while (i < toks.size) {
                if (toks[i] in listOf("M", "C", "L", "Z")) { cmd = toks[i]; i++; if (cmd == "Z") continue }
                when (cmd) {
                    "M", "L" -> { ax = toks[i].toFloat(); ay = toks[i + 1].toFloat(); pts += ax; pts += ay; i += 2 }
                    "C" -> {
                        val n = (0 until 6).map { toks[i + it].toFloat() }; i += 6
                        for (s in 1..8) {
                            val u = s / 8f; val v = 1 - u
                            pts += v * v * v * ax + 3 * v * v * u * n[0] + 3 * v * u * u * n[2] + u * u * u * n[4]
                            pts += v * v * v * ay + 3 * v * v * u * n[1] + 3 * v * u * u * n[3] + u * u * u * n[5]
                        }
                        ax = n[4]; ay = n[5]
                    }
                    else -> i++
                }
            }
            if (pts.size > 4 && kotlin.math.abs(pts[0] - pts[pts.size - 2]) < 1e-4 && kotlin.math.abs(pts[1] - pts[pts.size - 1]) < 1e-4) { pts.removeAt(pts.size - 1); pts.removeAt(pts.size - 1) }
            pts.toFloatArray()
        }
        val N: Int get() = POLY.size / 2

        /** The polygon's edges in chunks of CH (consecutive, so each chunk is a small piece of the outline). */
        const val CH = 8
        val NC: Int get() = (N + CH - 1) / CH

        /**
         * Edge i as (a, b): a = POLY point i, b = the point before it (the shader's old loop order), NC * CH of them;
         * the last chunk filled with horizontal edges far off (never the nearest, never crossed).
         */
        internal val EDGES: FloatArray by lazy {
            val out = FloatArray(NC * CH * 4)
            for (i in 0 until NC * CH) {
                if (i < N) {
                    val j = if (i == 0) N - 1 else i - 1
                    out[i * 4] = POLY[i * 2]; out[i * 4 + 1] = POLY[i * 2 + 1]; out[i * 4 + 2] = POLY[j * 2]; out[i * 4 + 3] = POLY[j * 2 + 1]
                } else { out[i * 4] = -10000f; out[i * 4 + 1] = -10000f; out[i * 4 + 2] = -9999f; out[i * 4 + 3] = -10000f }
            }
            out
        }

        /** Each chunk's box (min x, min y, max x, max y) over its real edges: no edge of it is nearer than its box. */
        internal val CBOX: FloatArray by lazy {
            val out = FloatArray(NC * 4)
            for (c in 0 until NC) {
                var x0 = Float.MAX_VALUE; var y0 = Float.MAX_VALUE; var x1 = -Float.MAX_VALUE; var y1 = -Float.MAX_VALUE
                for (i in c * CH until minOf(N, (c + 1) * CH)) for (k in 0..1) {
                    val x = EDGES[i * 4 + k * 2]; val y = EDGES[i * 4 + k * 2 + 1]
                    x0 = minOf(x0, x); y0 = minOf(y0, y); x1 = maxOf(x1, x); y1 = maxOf(y1, y)
                }
                out[c * 4] = x0; out[c * 4 + 1] = y0; out[c * 4 + 2] = x1; out[c * 4 + 3] = y1
            }
            out
        }

        /** The whole mark's box (centre, half size), the body and the legs and the perch: sdMark is never less than the distance to it. */
        internal val GBOX: FloatArray by lazy {
            var x0 = 31f; var y0 = 72f; var x1 = 89f; var y1 = 91f // the legs (50..55, 60..65 by 72..86) and the perch (31..89 by 85..91)
            for (i in 0 until N) { x0 = minOf(x0, POLY[i * 2]); y0 = minOf(y0, POLY[i * 2 + 1]); x1 = maxOf(x1, POLY[i * 2]); y1 = maxOf(y1, POLY[i * 2 + 1]) }
            floatArrayOf((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2)
        }

        /** Shaders.swift inkBody in AGSL: pixels, top-left origin (VIRT = iResolution, devPx = 1). */
        val AGSL: String by lazy { """
uniform shader iChannel0;
uniform float2 iResolution;
uniform float iTime;
uniform float iHeld;
uniform float3 markA;
uniform float3 markB;
uniform float4 icon;
uniform float3 sheet;
uniform float3 bg;
uniform float3 inkC;
uniform float3 eyeC;
uniform float dark;
uniform float blurK;
uniform float4 edge[${NC * CH}];
uniform float4 cbox[$NC];
uniform float4 gbox;
const int NC = $NC;
const int CH = $CH;
const float2 GLYPH_C = float2(50.5, 58.5);
// What a pixel may be off by where the ink's cost is cut (well under one 8-bit step, 1/255).
const float EPS = 0.001;

// hash12 of the Mac's shader at a cell's four corners, the fract(x * .1031) of each column and row taken once.
float hash3(float3 p3) { p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(float2 p) {
  float2 i = floor(p), f = fract(p); float2 u = f * f * (3.0 - 2.0 * f);
  float2 a = fract(i * .1031), b = fract((i + 1.0) * .1031);
  return mix(mix(hash3(a.xyx), hash3(float3(b.x, a.y, b.x)), u.x), mix(hash3(float3(a.x, b.y, a.x)), hash3(b.xyx), u.x), u.y);
}
float fbm(float2 p) {
  float s = 0.0, a = 0.5; float2x2 m = float2x2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = m * p; a *= 0.5; }
  return s;
}
// The raven's body: the distance to its outline (negative inside), as the Mac's loop over every edge,
// but a chunk of edges whose box is no nearer than the nearest found so far is not measured, and its
// crossings are counted only when the row passes through it (no edge of it can be crossed otherwise).
float sdPoly(float2 p) {
  float d = 1e30;
  for (int c = 0; c < NC; c++) { float2 v = edge[c * CH].xy - p; d = min(d, dot(v, v)); }
  float s = 1.0;
  for (int c = 0; c < NC; c++) {
    float4 bb = cbox[c];
    float2 q = max(max(bb.xy - p, p - bb.zw), 0.0);
    if (dot(q, q) < d) {
      for (int j = 0; j < CH; j++) {
        float4 ed = edge[c * CH + j];
        float2 a0 = ed.xy, b0 = ed.zw;
        float2 e = b0 - a0, w = p - a0;
        float2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
        d = min(d, dot(b, b));
        bool c1 = p.y >= a0.y; bool c2 = p.y < b0.y; bool c3 = e.x * w.y > e.y * w.x;
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
      }
    } else if (p.y >= bb.y && p.y < bb.w) {
      for (int j = 0; j < CH; j++) {
        float4 ed = edge[c * CH + j];
        float2 a0 = ed.xy, b0 = ed.zw;
        float2 e = b0 - a0, w = p - a0;
        bool c1 = p.y >= a0.y; bool c2 = p.y < b0.y; bool c3 = e.x * w.y > e.y * w.x;
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
      }
    }
  }
  return s * sqrt(d);
}
float sdBox(float2 p, float2 b) { float2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdSeg(float2 p, float2 a, float2 b, float r) { float2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
float sdMark(float2 g) {
  float d = sdPoly(g);
  d = min(d, sdBox(g - float2(52.5, 80.0), float2(2.5, 6.0)));
  d = min(d, sdBox(g - float2(62.5, 79.0), float2(2.5, 7.0)));
  return min(d, sdSeg(g, float2(34.0, 88.0), float2(86.0, 88.0), 3.0));
}
float inOut(float x) { x = clamp(x, 0.0, 1.0); return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) * 0.5; }
// The board under the ink (premultiplied: what it leaves clear is the window's colour).
float3 board(float2 q) { half4 s = iChannel0.eval(q); return float3(s.rgb) + bg * (1.0 - float(s.a)); }
float3 windowAt(float2 q, float blurPx) {
  float3 s = board(q);
  if (blurPx < 0.05) return s;
  s += board(q + float2(blurPx, blurPx)) + board(q + float2(-blurPx, blurPx));
  s += board(q + float2(blurPx, -blurPx)) + board(q + float2(-blurPx, -blurPx));
  return s / 5.0;
}
float3 glowOn(float3 col, float3 c, float a) { return dark > 0.5 ? col + c * a : mix(col, c, clamp(a, 0.0, 1.0)); }
// The most the ink's body, halo and aura can add where the mark is at least dLo away: what is
// skipped where this is under EPS cannot be seen.
float inkMost(float dLo, float soft, float spread, float hl, float fade, float auraK) {
  float dd = max(dLo, 0.0);
  float body = 1.0 - smoothstep(-soft, soft, dLo);
  float halo = spread > 0.0 ? spread * exp(-dd / hl) : 0.0;
  return min(body + halo * 0.75, 1.0) * fade + exp(-dd / 9.0) * auraK;
}

half4 main(float2 fragCoord) {
  float t = iTime;
  float tE = iTime + iHeld;
  float2 p = fragCoord;
  if (t >= 3.4) return half4(half3(board(p)), 1.0);

  // Where the mark is: large in the middle, then home to the bar's mark.
  float k = inOut((t - 2.15) / 0.75);
  float2 c = mix(markA.xy, markB.xy, k);
  float u = exp(mix(log(markA.z), log(markB.z), k));
  float2 g = (p - c) / u + GLYPH_C;
  float pxG = 1.0 / u;

  // The board washes in from the bar's mark, like ink spreading in water.
  float3 col = bg;
  if (t > 2.55) {
    float r = length(p - markB.xy) / iResolution.y;
    float front = (t - 2.55) * 2.4;
    float full = smoothstep(3.15, 3.4, t);
    // The noise moves the front by -0.2 to +0.19: past that the wash is known without it.
    float wash = full;
    if (r + 0.1875 <= front - 0.3) wash = 1.0;
    else if (r - 0.2 < front) {
      float n = fbm(p / iResolution.y * 5.0 + float2(t * 0.2, 0.0));
      wash = max(1.0 - smoothstep(front - 0.3, front, r + (n - 0.5) * 0.4), full);
    }
    if (wash > 0.0) {
      float settle = 1.0 - smoothstep(2.55, 3.35, t);
      float2 cp = markB.xy + (p - markB.xy) / (1.0 + 0.02 * settle);
      float3 win = windowAt(cp, settle * 0.8 * blurK);
      // The bar's own mark stays hidden until the flying one lands on it.
      float2 ib = abs(p - icon.xy) - icon.z + icon.w;
      float inIcon = 1.0 - smoothstep(-1.0, 1.0, length(max(ib, 0.0)) + min(max(ib.x, ib.y), 0.0) - icon.w);
      win = mix(win, sheet, inIcon * (1.0 - smoothstep(2.85, 3.05, t)));
      col = mix(bg, win, wash);
    }
  }
  float markV = 1.0 - smoothstep(3.0, 3.2, t);
  if (markV <= 0.0) return half4(half3(col), 1.0);

  // Ink gathering: the shape seen through a swirl that relaxes to nothing.
  float pA = smoothstep(0.05, 2.0, t);
  float spread = pow(1.0 - pA, 2.0);
  float soft = max(pxG * 0.7, 20.0 * pow(spread, 0.75));
  float hl = 4.0 + 28.0 * spread;
  float fade = smoothstep(0.0, 0.8, t) * markV;
  float auraK = smoothstep(1.3, 2.0, t) * (1.0 - k) * 0.10 * markV;
  float dens = 0.0;
  float aura = 0.0;
  float3 inkCol = inkC;
  // The swirl carries a point at most 99.75 * spread glyph units along each axis (|fbm - 0.5| <= 0.5):
  // 1.2 * 0.5 * 95 of it from w1, 0.9 * 0.5 * 95 from w2.
  bool near = inkMost(sdBox(g - gbox.xy, gbox.zw + 99.75 * spread), soft, spread, hl, fade, auraK) >= EPS;
  float2 w2 = float2(0.0);
  float2 disp = float2(0.0);
  if (near && spread > 0.0) {
    float2 q = g * 0.03;
    float2 w1 = float2(fbm(q + float2(0.0, t * 0.35)), fbm(q + float2(5.2, 1.3) - t * 0.3)) - 0.5;
    near = inkMost(sdBox(g + w1 * (1.2 * 95.0 * spread) - gbox.xy, gbox.zw + 42.75 * spread), soft, spread, hl, fade, auraK) >= EPS;
    if (near) {
      w2 = float2(fbm(q * 2.1 + 3.0 * w1 + float2(1.7, 9.2) + t * 0.25), fbm(q * 2.1 + 3.0 * w1 + float2(8.3, 2.8) - t * 0.2)) - 0.5;
      disp = (w1 * 1.2 + w2 * 0.9) * 95.0 * spread;
    }
  }
  if (near) {
    float2 gd = g + disp;
    if (inkMost(sdBox(gd - gbox.xy, gbox.zw), soft, spread, hl, fade, auraK) >= EPS) {
      float d = sdMark(gd);
      float body = 1.0 - smoothstep(-soft, soft, d);
      float halo = 0.0;
      if (spread > 0.0) {
        float env = exp(-max(d, 0.0) / hl) * spread;
        // Its wisps only where the halo can show at all (its share of a pixel, its colour's too, under EPS).
        if (env * 0.75 * fade * 3.5 >= EPS) {
          float wisp = smoothstep(0.40, 0.80, fbm(g * 0.05 + w2 * 4.0 - t * 0.1));
          halo = wisp * env;
        }
      }
      dens = clamp(body + halo * 0.75, 0.0, 1.0) * smoothstep(0.0, 0.8, t);
      inkCol = mix(float3(0.22, 0.38, 0.66), inkC, smoothstep(0.25, 0.9, dens + (1.0 - spread) * 0.6));
      aura = exp(-max(d, 0.0) / 9.0) * smoothstep(1.3, 2.0, t) * (1.0 - k) * 0.10;
    }
  }

  // The eye opens with one ripple (its own clock: it runs on while the mark waits for the board).
  float eD = length(g - float2(65.0, 32.0)) - 6.5;
  float eyeOn = smoothstep(1.75, 2.1, tE);
  float eye = (1.0 - smoothstep(-pxG * 0.7, pxG * 0.7, eD)) * eyeOn;
  float rT = tE - 1.85;
  float ripple = rT > 0.0 ? exp(-abs(eD - rT * 75.0) / 2.0) * (1.0 - smoothstep(0.0, 0.7, rT)) * 0.5 : 0.0;
  float eGlow = exp(-max(eD, 0.0) / 6.0) * eyeOn * (0.18 + 0.5 * (1.0 - smoothstep(2.1, 2.9, tE)));

  col = mix(col, inkCol, dens * markV);
  col = glowOn(col, inkC, aura * markV);
  col = mix(col, eyeC, eye * markV);
  col = glowOn(col, eyeC, ripple * markV * 0.55);
  // The eye's glow is light, added in light too (around the eye, which keeps its colour): mixed in, it drew
  // the paper toward the eye's blue, a grey ring.
  col += eyeC * (eGlow * markV * 0.55 * (dark > 0.5 ? 1.0 : 1.0 - eye));
  return half4(half3(col), 1.0);
}
""" }
    }
}

/** The weak-GPU guard: the shader's first frames, judged on the GPU's time (pure, for ShaderInkTest). */
internal object InkGuard {
    /** About a 60 Hz frame: over it on the GPU, the ink would stutter, so today's version plays instead. */
    const val BUDGET_MS = 20.0
    /** The first frames left out (the shader compiled, the board's first composite). */
    const val SKIP = 3
    /** Then this many frames judged. */
    const val JUDGE = 5

    /** The frames kept for the run's numbers (a run is about 410 at 120 Hz; a debug clock freeze runs on). */
    const val KEEP = 4000

    fun median(v: List<Double>): Double {
        if (v.isEmpty()) return 0.0
        val s = v.sorted(); val m = s.size / 2
        return if (s.size % 2 == 1) s[m] else (s[m - 1] + s[m]) / 2
    }

    /** The p-th percentile (nearest rank): p90 is the frame time 90 % of the frames stay within. */
    fun percentile(v: List<Double>, p: Double): Double {
        if (v.isEmpty()) return 0.0
        val s = v.sorted()
        return s[(kotlin.math.ceil(p / 100.0 * s.size).toInt() - 1).coerceIn(0, s.size - 1)]
    }

    /** The whole run's line for the log (the first SKIP frames left out, as in the guard): frames, GPU median and p90, in all median and p90. */
    fun runStats(gpuMs: List<Double>, totalMs: List<Double>): String {
        val g = gpuMs.drop(SKIP); val t = totalMs.drop(SKIP)
        fun f(x: Double) = "%.1f".format(java.util.Locale.ROOT, x)
        return "${g.size} frames, median ${f(median(g))} ms, p90 ${f(percentile(g, 90.0))} ms (in all median ${f(median(t))} ms, p90 ${f(percentile(t, 90.0))} ms)"
    }

    /** Too slow when the frames judged take over the budget each, as a rule (their median): one slow frame is not the GPU. */
    fun tooSlow(gpuMs: List<Double>, budget: Double = BUDGET_MS) = gpuMs.isNotEmpty() && median(gpuMs) > budget
}
