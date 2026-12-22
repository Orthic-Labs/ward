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
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * The launcher: turns device unlock on (enrolment), unlocks it, locks it, turns it back on after a biometric change, and shows
 * a searchable list of the cards and addresses in the vault.
 *
 * Modes: [Mode.ENROL] (no device unlock yet), [Mode.REENROL] (the key was invalidated by a biometric change; the blob is
 * gone), [Mode.LOCKED], [Mode.UNLOCKED] and [Mode.BROKEN] (the native library does not match this build).
 *
 * The root key is never kept. Enrolment takes it from `nativeEnrol`, hands it to [DeviceUnlockKey.enroll] and wipes it in
 * both callbacks. Unlock hands it to `nativeFillItems` and wipes it there. The list holds no secret, and leaving the screen
 * (onStop) locks it, so a return needs the fingerprint or face again.
 *
 * Password and Secret Key are Java Strings: they cannot be wiped, a limit of the platform, said in the README.
 */
internal class MainActivity : AppCompatActivity() {
    private enum class Mode { BROKEN, ENROL, REENROL, LOCKED, UNLOCKED }

    private val device = DeviceUnlockKey(this)
    private val worker: ExecutorService = Executors.newSingleThreadExecutor()
    private lateinit var root: FrameLayout

    private var mode = Mode.LOCKED
    private var notice: Int? = null
    private var items: List<ListItem> = emptyList()

    // Bumped by every lock. A background result from before a lock is dropped, so nothing shows after the screen was left.
    private var epoch = 0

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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // No screenshot or recents thumbnail of the password fields or the list.
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        root = FrameLayout(this)
        setContentView(root)
        mode = when {
            !abiMatches() -> Mode.BROKEN
            device.isEnrolled() -> Mode.LOCKED
            else -> Mode.ENROL
        }
        render()
    }

    override fun onStop() {
        lock()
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

    /** Drops the list and any pending result, and shows the locked screen (or enrolment, when device unlock is off). */
    private fun lock() {
        if (mode == Mode.BROKEN) return
        epoch++
        items = emptyList()
        notice = null
        mode = if (device.isEnrolled()) Mode.LOCKED else Mode.ENROL
        render()
    }

    private fun startUnlock() {
        device.unlock(
            activity = this,
            title = getString(R.string.prompt_title_unlock),
            subtitle = null,
            negative = getString(R.string.prompt_negative),
            onKey = { key -> readItems(key) },
            onFailure = { failure -> onUnlockFailure(failure) },
        )
    }

    /** Reads the list with the root key, then wipes the key whatever the answer. */
    private fun readItems(key: ByteArray) {
        val started = epoch
        background(onRejected = { key.fill(0) }) {
            val answer = try {
                NativeCall.of(NativeVault.nativeFillItems(key))
            } catch (e: UnsatisfiedLinkError) {
                NativeCall.of(null)
            } finally {
                key.fill(0)
            }
            val rows = if (answer.ok) ItemIndex.parse(answer.json) else null
            foreground {
                if (started != epoch) return@foreground
                if (rows == null) {
                    mode = Mode.LOCKED
                    notice = R.string.list_failed
                } else {
                    items = rows
                    mode = Mode.UNLOCKED
                    notice = null
                }
                render()
            }
        }
    }

    private fun onUnlockFailure(failure: UnlockFailure) {
        when (failure) {
            UnlockFailure.INVALIDATED -> {
                mode = Mode.REENROL
                notice = R.string.reenrol_invalidated
            }
            UnlockFailure.NOT_ENROLLED -> {
                mode = Mode.ENROL
                notice = null
            }
            UnlockFailure.CANCELLED -> {
                mode = Mode.LOCKED
                notice = null
            }
            UnlockFailure.UNAVAILABLE -> {
                mode = Mode.LOCKED
                notice = R.string.unlock_unavailable
            }
            UnlockFailure.FAILED -> {
                mode = Mode.LOCKED
                notice = R.string.unlock_failed
            }
        }
        render()
    }

    /** Takes the typed password and Secret Key, asks the vault for the root key, then seals it under the biometric key. */
    private fun submitEnrol() {
        val password = passwordField?.text?.toString().orEmpty()
        val secret = secretField?.text?.toString().orEmpty()
        passwordField?.text?.clear()
        secretField?.text?.clear()
        if (password.isEmpty() || secret.isEmpty()) {
            notice = R.string.enrol_missing
            render()
            return
        }
        submitButton?.isEnabled = false
        val started = epoch
        background {
            val rootKey = try {
                NativeVault.nativeEnrol(password, secret)
            } catch (e: UnsatisfiedLinkError) {
                null
            }
            foreground(onSkipped = { rootKey?.fill(0) }) {
                if (started != epoch) {
                    rootKey?.fill(0)
                    return@foreground
                }
                if (rootKey == null) {
                    notice = R.string.enrol_refused
                    render()
                    return@foreground
                }
                seal(rootKey)
            }
        }
    }

    /** Seals [rootKey] under a new biometric key (replacing any earlier one) and wipes it in both outcomes. */
    private fun seal(rootKey: ByteArray) {
        device.enroll(
            activity = this,
            rootKey = rootKey,
            title = getString(R.string.prompt_title_enrol),
            negative = getString(R.string.prompt_negative),
            onDone = {
                rootKey.fill(0)
                mode = Mode.LOCKED
                notice = R.string.enrol_done
                render()
            },
            onFailure = { failure ->
                rootKey.fill(0)
                notice = when (failure) {
                    UnlockFailure.CANCELLED -> R.string.enrol_cancelled
                    UnlockFailure.UNAVAILABLE -> R.string.enrol_unavailable
                    else -> R.string.enrol_failed
                }
                mode = if (device.isEnrolled()) Mode.LOCKED else Mode.ENROL
                render()
            },
        )
    }

    /** Runs [block] on the worker. When the worker has shut down, [onRejected] runs instead so a secret is still wiped. */
    private fun background(onRejected: () -> Unit = {}, block: () -> Unit) {
        try {
            worker.execute(block)
        } catch (e: RejectedExecutionException) {
            // The activity is finishing; nothing is waiting for the result.
            onRejected()
        }
    }

    /** Runs [block] on the main thread, or [onSkipped] when the activity is finishing, so a secret is still wiped. */
    private fun foreground(onSkipped: () -> Unit = {}, block: () -> Unit) {
        runOnUiThread {
            if (isFinishing || isDestroyed) onSkipped() else block()
        }
    }

    private fun render() {
        val screen: View = when (mode) {
            Mode.BROKEN -> brokenView()
            Mode.ENROL, Mode.REENROL -> enrolView()
            Mode.LOCKED -> lockedView()
            Mode.UNLOCKED -> unlockedView()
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
        notice?.let { col.addRow(bodyView(it)) }
        val button = Button(this).apply {
            setText(R.string.unlock_button)
            isEnabled = device.canAuthenticate()
            setOnClickListener { startUnlock() }
        }
        col.addRow(button)
        if (!button.isEnabled) col.addRow(bodyView(R.string.unlock_no_biometric))
        return col
    }

    private fun enrolView(): View {
        val reenrol = mode == Mode.REENROL
        val col = column()
        col.addView(titleView(if (reenrol) R.string.reenrol_title else R.string.enrol_title), matchWrap())
        col.addRow(bodyView(if (reenrol) R.string.reenrol_intro else R.string.enrol_intro))
        notice?.let { col.addRow(bodyView(it)) }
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
                setOnClickListener { lock() }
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
        if (items.isEmpty()) col.addRow(bodyView(R.string.list_empty))
        return col
    }

    /** Shows the rows that match the search text, and how many. */
    private fun applyFilter() {
        val adapter = resultAdapter ?: return
        val query = searchField?.text?.toString().orEmpty()
        val shown = ItemIndex.search(items, query)
        adapter.clear()
        adapter.addAll(shown.map { labelFor(it) })
        countView?.text = getString(R.string.list_count, shown.size, items.size)
    }

    private fun labelFor(item: ListItem): String =
        when (item.kind) {
            RowKind.CARD -> getString(R.string.list_card_label, item.title, item.cardholder, item.lastFour)
            RowKind.ADDRESS -> getString(R.string.list_address_label, item.title, item.lines.joinToString(", "))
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
