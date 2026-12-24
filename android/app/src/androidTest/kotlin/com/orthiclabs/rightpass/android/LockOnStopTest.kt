package com.orthiclabs.rightpass.android

import android.text.method.PasswordTransformationMethod
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Leaving the launcher screen locks it. What a lock drops is RightKit's and tested there (`UnlockControllerTest`); this
 * checks that the activity asks for it. NOT RUN YET. For an emulator with no enrolment: the test run removes the app and
 * its data from the device.
 */
class LockOnStopTest {
    @Test
    fun aTypedPasswordIsGoneAfterTheScreenWasLeft() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            var left: MainActivity? = null
            scenario.onActivity {
                left = it
                passwordField(it).setText(TYPED)
            }
            scenario.onActivity { assertEquals(TYPED, passwordField(it).text.toString()) }
            scenario.moveToState(Lifecycle.State.CREATED)
            scenario.moveToState(Lifecycle.State.RESUMED)
            scenario.onActivity {
                assertSame("the system made a new screen, so this proves nothing", left, it)
                assertEquals("", passwordField(it).text.toString())
            }
        }
    }

    @Test
    fun aTypedPasswordIsShownMasked() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity {
                assertTrue(passwordField(it).transformationMethod is PasswordTransformationMethod)
            }
        }
    }

    private fun passwordField(activity: MainActivity): EditText {
        val hint = activity.getString(R.string.enrol_password_hint)
        val field = views(activity.window.decorView).filterIsInstance<EditText>().firstOrNull { it.hint?.toString() == hint }
        return checkNotNull(field) { "the enrolment screen is not shown: use a device without an enrolment" }
    }

    private fun views(view: View): List<View> =
        listOf(view) + if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList()

    private companion object {
        const val TYPED = "synthetic-password"
    }
}
