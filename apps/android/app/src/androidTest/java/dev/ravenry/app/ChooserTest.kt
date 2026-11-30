package dev.ravenry.app

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.provider.MediaStore
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The page's file inputs open the phone's own menu (the attach picture A: "its photos, the camera or a file"):
 * the chat's photo button (an input with no accept, several files) opens Android's chooser with the phone's photos
 * and the camera beside the files; an input for PDFs only, the files alone; a photo taken comes back to the page as a content URI of the
 * photo's bytes; going back gives the page nothing. Run on an emulator only (apps/phone/tools/chooser-android.mjs).
 */
@RunWith(AndroidJUnit4::class)
class ChooserTest {
    private val cert = HeldCertificate.Builder().commonName("Ravenry hub").ecdsa256().build()
    private val server = MockWebServer()
    private val inst get() = InstrumentationRegistry.getInstrumentation()
    private val ctx get() = inst.targetContext

    @Before fun up() {
        server.useHttps(HandshakeCertificates.Builder().heldCertificate(cert).build().sslSocketFactory(), false)
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when (request.path) {
                "/api/phone/me" -> MockResponse().setBody("""{"device":{"id":"d1","name":"Test phone"},"hub":{"name":"Test Mac","api":1},"access":true}""")
                "/api/events" -> MockResponse().setBody("event: state\ndata: {\"projects\":[]}\n\n").setHeader("Content-Type", "text/event-stream")
                else -> MockResponse().setResponseCode(404).setBody("""{"error":"unknown"}""")
            }
        }
        server.start()
        Store.get(ctx).save(Paired("Test Mac", listOf("127.0.0.1"), server.port, Pins.of(cert.certificate), "test-token", "d1", "Test phone"))
        Hub.reset()
        // Allowed beforehand, as after the person's yes: the test reads the chooser, not the permission dialog.
        inst.uiAutomation.grantRuntimePermission(ctx.packageName, Manifest.permission.CAMERA)
    }

    @After fun down() {
        Store.get(ctx).clear(); Hub.reset(); ConnectionService.stop(ctx)
        server.shutdown()
    }

    private class Params(private val types: Array<String>, private val multiple: Boolean) : WebChromeClient.FileChooserParams() {
        override fun getMode() = if (multiple) MODE_OPEN_MULTIPLE else MODE_OPEN
        override fun getAcceptTypes() = types
        override fun isCaptureEnabled() = false
        override fun getTitle(): CharSequence? = null
        override fun getFilenameHint(): String? = null
        override fun createIntent(): Intent = Intent(Intent.ACTION_GET_CONTENT)
    }

    private fun texts(n: AccessibilityNodeInfo?, out: MutableList<String> = mutableListOf()): MutableList<String> {
        if (n == null) return out
        n.text?.toString()?.takeIf { it.isNotBlank() }?.let { out += it }
        n.contentDescription?.toString()?.takeIf { it.isNotBlank() }?.let { out += it }
        for (i in 0 until n.childCount) texts(n.getChild(i), out)
        return out
    }

    /** The words on screen once `want` shows (or after 15 s), from every window. */
    private fun screenWords(want: (List<String>) -> Boolean): List<String> {
        val until = System.currentTimeMillis() + 15000
        var seen = emptyList<String>()
        while (System.currentTimeMillis() < until) {
            seen = inst.uiAutomation.windows.flatMap { texts(it.root) } + texts(inst.uiAutomation.rootInActiveWindow)
            if (want(seen)) return seen
            Thread.sleep(300)
        }
        return seen
    }

    @Test fun thePhotoButtonOpensTheMenuWithTheCamera() {
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            var web: WebView? = null
            sc.onActivity { web = it.webView() }
            Thread.sleep(2000)
            val got = CountDownLatch(1)
            var back: Array<Uri>? = arrayOf()
            val cb = ValueCallback<Array<Uri>> { v -> back = v; got.countDown() }
            // What the WebView calls when the chat's photo button is tapped: an input with no accept, several files.
            inst.runOnMainSync { web!!.webChromeClient!!.onShowFileChooser(web!!, cb, Params(arrayOf(""), true)) }
            val photos = FileChooser.photosIntent(ctx, true)?.resolveActivity(ctx.packageManager)?.let { ctx.packageManager.getActivityInfo(it, 0).loadLabel(ctx.packageManager).toString() }
            val words = screenWords { w -> w.any { it == "Camera" } && w.any { it == "Files" } && (photos == null || w.any { it == photos }) }
            // The picture of it once it has slid up, and its words, for the person to look at (pulled by the runner).
            Thread.sleep(1500)
            inst.uiAutomation.takeScreenshot()?.let { b -> File(ctx.filesDir, "chooser.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
            File(ctx.filesDir, "chooser.txt").writeText(words.joinToString("\n"))
            assertTrue("the chooser offers the photos ($photos), the camera and the files: $words", words.contains("Camera") && words.contains("Files") && (photos == null || words.contains(photos)))
            assertNotNull("the photo picker is on this phone", photos)
            // The phone's photos open from it (the chooser hands its result back to the page): the photo picker on screen.
            fun find(n: AccessibilityNodeInfo?, w: String): AccessibilityNodeInfo? {
                if (n == null) return null
                if (n.text?.toString() == w) return n
                for (i in 0 until n.childCount) find(n.getChild(i), w)?.let { return it }
                return null
            }
            val hit = find(inst.uiAutomation.rootInActiveWindow, photos!!) ?: inst.uiAutomation.windows.firstNotNullOfOrNull { find(it.root, photos) }
            assertNotNull("the photos entry is on screen", hit)
            // A tap where it shows, as a finger would.
            val r = android.graphics.Rect().also { hit!!.getBoundsInScreen(it) }
            inst.uiAutomation.executeShellCommand("input tap ${r.centerX()} ${r.centerY()}").close()
            val until = System.currentTimeMillis() + 15000
            var pkg = ""
            while (System.currentTimeMillis() < until) {
                pkg = inst.uiAutomation.rootInActiveWindow?.packageName?.toString() ?: ""
                if (pkg.contains("media") || pkg.contains("photopicker")) break
                Thread.sleep(300)
            }
            Thread.sleep(1200)
            inst.uiAutomation.takeScreenshot()?.let { b -> File(ctx.filesDir, "photos.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
            assertTrue("the photo picker opened from the menu: $pkg", pkg.contains("media") || pkg.contains("photopicker"))
            assertEquals("the page waits while the photos are open", 1L, got.count)
            // Back: the page gets nothing, so its input can be tapped again.
            inst.uiAutomation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)
            assertTrue("the page heard back from the chooser", got.await(10, TimeUnit.SECONDS))
            assertNull(back)
        }
    }

    @Test fun anInputForPdfsOnlyOpensTheFilesAlone() {
        val shot = FileChooser.shotFile(ctx)
        assertTrue(!FileChooser.takesPictures(listOf("application/pdf")))
        assertTrue(FileChooser.takesPictures(emptyList()) && FileChooser.takesPictures(listOf("image/*")))
        val docs = FileChooser.intent(ctx, listOf("application/pdf"), false, null)
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, docs.action)
        assertEquals("application/pdf", docs.type)
        val menu = FileChooser.intent(ctx, emptyList(), true, shot)
        assertEquals(Intent.ACTION_CHOOSER, menu.action)
        @Suppress("DEPRECATION") val more = menu.getParcelableArrayExtra(Intent.EXTRA_INITIAL_INTENTS)!!.map { it as Intent }
        assertEquals(listOf(MediaStore.ACTION_PICK_IMAGES, MediaStore.ACTION_IMAGE_CAPTURE), more.map { it.action })
        assertEquals(10, more[0].getIntExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 0))
        val cam = more[1]
        @Suppress("DEPRECATION") val out = cam.getParcelableExtra<Uri>(MediaStore.EXTRA_OUTPUT)!!
        assertEquals("${ctx.packageName}.files", out.authority)
        @Suppress("DEPRECATION") val inner = menu.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, inner.action)
        assertTrue(inner.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false))
    }

    @Test fun aPhotoTakenComesBackToThePage() {
        val shot = FileChooser.shotFile(ctx)
        val bytes = ByteArray(4096) { (it % 251).toByte() }
        shot.writeBytes(bytes)
        // The camera wrote the photo and gave back no data: its URI, with its bytes.
        val got = FileChooser.chosen(ctx, true, null, shot)
        assertNotNull(got)
        assertEquals(1, got!!.size)
        assertArrayEquals(bytes, ctx.contentResolver.openInputStream(got[0])!!.use { it.readBytes() })
        // A file picked instead: that file, the empty photo gone.
        val shot2 = FileChooser.shotFile(ctx)
        val picked = Uri.parse("content://com.android.providers.downloads.documents/document/7")
        assertArrayEquals(arrayOf(picked), FileChooser.chosen(ctx, true, Intent().setData(picked), shot2))
        assertTrue(!shot2.exists())
        // Back: nothing, the photo's file gone.
        assertNull(FileChooser.chosen(ctx, false, null, shot))
        assertTrue(!shot.exists())
    }
}
