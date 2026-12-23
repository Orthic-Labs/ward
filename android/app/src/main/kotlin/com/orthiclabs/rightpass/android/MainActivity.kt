package com.orthiclabs.rightpass.android

import android.graphics.Typeface
import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightkit.android.items.ItemIndex
import com.orthiclabs.rightkit.android.items.ListItem
import com.orthiclabs.rightkit.android.items.RowKind
import com.orthiclabs.rightkit.android.unlock.UnlockController
import com.orthiclabs.rightkit.android.unlock.UnlockHost
import com.orthiclabs.rightkit.android.unlock.UnlockMode
import com.orthiclabs.rightkit.android.unlock.UnlockNotice
import com.orthiclabs.rightkit.android.unlock.UnlockPrompts
import org.json.JSONObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * The launcher screen: turns device unlock on (enrolment), unlocks it, locks it, turns it back on after a biometric change, and
 * shows a searchable list of the cards and addresses in the vault.
 *
 * The state machine (modes, notices, the lock epoch and the secret hand-off) is RightKit's [UnlockController]. This activity owns
 * the views and the app's strings, and calls the native vault for the two answers the controller asks for.
 *
 * Password and Secret Key are Java Strings: they cannot be wiped, a limit of the platform, said in the README.
 */
internal class MainActivity : AppCompatActivity(), UnlockHost<FragmentActivity> {
    private val worker: ExecutorService = Executors.newSingleThreadExecutor()
    private lateinit var root: FrameLayout
    private lateinit var controller: UnlockController<FragmentActivity>

    private var passwordField: EditText? = null
    private var secretField: EditText? = null
    private var submitButton: Button? = null
    private var searchField: EditText? = null
    private var countView: TextView? = null
    private var resultAdapter: ArrayAdapter<String>? = null

    private val filterWatcher = object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = applyFilter()
        override fun afterTextChanged(s: Editable?) = Unit
    }

    override val activity: FragmentActivity
        get() = this

    override val gone: Boolean
        get() = isFinishing || isDestroyed

    override fun runOnMain(block: () -> Unit) {
        runOnUiThread { block() }
    }

    override fun stateChanged() {
        render()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // No screenshot or recents thumbnail of the password fields or the list.
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        root = FrameLayout(this)
        setContentView(root)
        controller = UnlockController(
            device = deviceUnlock(this),
            host = this,
            prompts = UnlockPrompts(
                unlockTitle = getString(R.string.prompt_title_unlock),
                enrolTitle = getString(R.string.prompt_title_enrol),
                negative = getString(R.string.prompt_negative),
            ),
            readAnswer = { key -> readAnswer(key) },
            enrolRootKey = { password, secret -> enrolRootKey(password, secret) },
            worker = worker,
        )
        controller.start(libraryMatches = abiMatches())
    }

    override fun onStop() {
        controller.lock()
        super.onStop()
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }

    private fun abiMatches(): Boolean =
        try {
            NativeVault.nativeAbiVersion() == NativeVault.ABI_VERSION
        } catch (e: UnsatisfiedLinkError) {
            false
        }

    /** The list answer for the root key [key], or null when the vault refused. The controller wipes the key. */
    private fun readAnswer(key: ByteArray): JSONObject? {
        val answer = try {
            NativeCall.of(NativeVault.nativeFillItems(key))
        } catch (e: UnsatisfiedLinkError) {
            NativeCall.of(null)
        }
        return if (answer.ok) answer.json else null
    }

    /** The root key the vault gives for a password and Secret Key, or null when it refuses. The controller wipes it. */
    private fun enrolRootKey(password: String, secret: String): ByteArray? =
        try {
            NativeVault.nativeEnrol(password, secret)
        } catch (e: UnsatisfiedLinkError) {
            null
        }

    /** Takes the typed password and Secret Key from the fields, and clears the fields at once. */
    private fun submitEnrol() {
        val password = passwordField?.text?.toString().orEmpty()
        val secret = secretField?.text?.toString().orEmpty()
        passwordField?.text?.clear()
        secretField?.text?.clear()
        submitButton?.isEnabled = false
        controller.submitEnrol(password, secret)
    }

    private fun render() {
        val screen: View = when (controller.mode) {
            UnlockMode.BROKEN -> brokenView()
            UnlockMode.ENROL, UnlockMode.REENROL -> enrolView()
            UnlockMode.LOCKED -> lockedView()
            UnlockMode.UNLOCKED -> unlockedView()
        }
        root.removeAllViews()
        root.addView(screen, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    private fun brokenView(): View {
        val col = column()
        col.addView(titleView(R.string.app_name), matchWrap())
        col.addRow(bodyView(R.string.abi_mismatch))
        return col
    }

    private fun lockedView(): View {
        val col = column()
        col.addView(titleView(R.string.app_name), matchWrap())
        col.addRow(bodyView(R.string.locked_intro))
        controller.notice?.let { col.addRow(bodyView(it.textRes())) }
        val button = Button(this).apply {
            setText(R.string.unlock_button)
            isEnabled = controller.canUnlock()
            setOnClickListener { controller.startUnlock() }
        }
        col.addRow(button)
        if (!button.isEnabled) col.addRow(bodyView(R.string.unlock_no_biometric))
        return col
    }

    private fun enrolView(): View {
        val reenrol = controller.mode == UnlockMode.REENROL
        val col = column()
        col.addView(titleView(if (reenrol) R.string.reenrol_title else R.string.enrol_title), matchWrap())
        col.addRow(bodyView(if (reenrol) R.string.reenrol_intro else R.string.enrol_intro))
        controller.notice?.let { col.addRow(bodyView(it.textRes())) }
        val password = secretEdit(R.string.enrol_password_hint)
        val secret = secretEdit(R.string.enrol_secret_hint)
        passwordField = password
        secretField = secret
        col.addRow(password)
        col.addRow(secret)
        val button = Button(this).apply {
            setText(R.string.enrol_submit)
            setOnClickListener { submitEnrol() }
        }
        submitButton = button
        col.addRow(button)
        return ScrollView(this).apply {
            addView(
                col,
                FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT),
            )
        }
    }

    private fun unlockedView(): View {
        val col = column()
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        top.addView(
            titleView(R.string.app_name),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        top.addView(
            Button(this).apply {
                setText(R.string.lock_button)
                setOnClickListener { controller.lock() }
            },
        )
        col.addView(top, matchWrap())

        val search = EditText(this).apply {
            setHint(R.string.search_hint)
            isSingleLine = true
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
            addTextChangedListener(filterWatcher)
        }
        searchField = search
        val count = TextView(this)
        countView = count
        val adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, ArrayList<String>())
        resultAdapter = adapter
        val list = ListView(this).apply {
            this.adapter = adapter
        }
        col.addRow(search)
        col.addRow(count)
        col.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        applyFilter()
        if (controller.items.isEmpty()) col.addRow(bodyView(R.string.list_empty))
        return col
    }

    /** Shows the rows that match the search text, and how many. */
    private fun applyFilter() {
        val adapter = resultAdapter ?: return
        val query = searchField?.text?.toString().orEmpty()
        val shown = ItemIndex.search(controller.items, query)
        adapter.clear()
        adapter.addAll(shown.map { labelFor(it) })
        countView?.text = getString(R.string.list_count, shown.size, controller.items.size)
    }

    private fun labelFor(item: ListItem): String =
        when (item.kind) {
            RowKind.CARD -> getString(R.string.list_card_label, item.title, item.cardholder, item.lastFour)
            RowKind.ADDRESS -> getString(R.string.list_address_label, item.title, item.lines.joinToString(", "))
        }

    /** The app's text for a notice the controller raised. */
    private fun UnlockNotice.textRes(): Int =
        when (this) {
            UnlockNotice.LIST_FAILED -> R.string.list_failed
            UnlockNotice.REENROL_INVALIDATED -> R.string.reenrol_invalidated
            UnlockNotice.UNLOCK_UNAVAILABLE -> R.string.unlock_unavailable
            UnlockNotice.UNLOCK_FAILED -> R.string.unlock_failed
            UnlockNotice.ENROL_MISSING -> R.string.enrol_missing
            UnlockNotice.ENROL_REFUSED -> R.string.enrol_refused
            UnlockNotice.ENROL_DONE -> R.string.enrol_done
            UnlockNotice.ENROL_CANCELLED -> R.string.enrol_cancelled
            UnlockNotice.ENROL_UNAVAILABLE -> R.string.enrol_unavailable
            UnlockNotice.ENROL_FAILED -> R.string.enrol_failed
        }

    private fun column(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val pad = dp(24)
        setPadding(pad, pad, pad, pad)
    }

    private fun titleView(res: Int): TextView = TextView(this).apply {
        setText(res)
        textSize = 22f
        typeface = Typeface.DEFAULT_BOLD
    }

    private fun bodyView(res: Int): TextView = TextView(this).apply {
        setText(res)
        textSize = 16f
    }

    private fun secretEdit(hint: Int): EditText = EditText(this).apply {
        setHint(hint)
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        isSingleLine = true
        setSaveEnabled(false)
        setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
    }

    private fun matchWrap(): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

    private fun LinearLayout.addRow(view: View) {
        addView(view, matchWrap().apply { topMargin = dp(12) })
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
