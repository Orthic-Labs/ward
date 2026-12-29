package com.orthiclabs.ward.android

import android.graphics.Typeface
import android.os.Build
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import com.orthiclabs.rightkit.android.items.ItemIndex
import com.orthiclabs.rightkit.android.items.ListItem
import com.orthiclabs.rightkit.android.items.RowKind
import com.orthiclabs.rightkit.android.launcher.VaultLauncherActivity
import com.orthiclabs.rightkit.android.unlock.SecretFields
import com.orthiclabs.rightkit.android.unlock.UnlockMode
import com.orthiclabs.rightkit.android.unlock.UnlockNotice
import com.orthiclabs.rightkit.android.unlock.UnlockPrompts

/**
 * The launcher screen: creates the vault, turns device unlock on (enrolment), unlocks and locks it, shows a searchable list of
 * the logins, cards and addresses in the vault, and opens the system screens where Ward is made the password and passkey provider.
 *
 * The screen's lifecycle, its capture block, the state machine and the native vault calls are RightKit's
 * [VaultLauncherActivity]. This activity owns the views and the app's strings.
 *
 * Passwords are Java Strings: they cannot be wiped, a limit of the platform, said in the README.
 */
internal class MainActivity : VaultLauncherActivity() {
    private var passwordField: EditText? = null
    private var confirmField: EditText? = null
    private var submitButton: Button? = null
    private var searchField: EditText? = null
    private var countView: TextView? = null
    private var resultAdapter: ArrayAdapter<String>? = null

    private val filterWatcher = object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = applyFilter()
        override fun afterTextChanged(s: Editable?) = Unit
    }

    override fun unlockPrompts(): UnlockPrompts = UnlockPrompts(
        unlockTitle = getString(R.string.prompt_title_unlock),
        enrolTitle = getString(R.string.prompt_title_enrol),
        negative = getString(R.string.prompt_negative),
    )

    override fun screen(): View =
        when (controller.mode) {
            UnlockMode.BROKEN -> brokenView()
            UnlockMode.CREATE -> createView()
            UnlockMode.ENROL, UnlockMode.REENROL -> enrolView()
            UnlockMode.LOCKED -> lockedView()
            UnlockMode.UNLOCKED -> unlockedView()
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
        if (!button.isEnabled) col.addRow(bodyView(R.string.unlock_no_screen_lock))
        col.addProviderRows()
        return col
    }

    private fun createView(): View {
        val col = column()
        col.addView(titleView(R.string.create_title), matchWrap())
        col.addRow(bodyView(R.string.create_intro))
        controller.notice?.let { col.addRow(bodyView(it.textRes())) }
        val password = secretEdit(R.string.password_hint)
        val confirm = secretEdit(R.string.confirm_hint)
        passwordField = password
        confirmField = confirm
        col.addRow(password)
        col.addRow(confirm)
        val button = Button(this).apply {
            setText(R.string.create_submit)
            setOnClickListener { submitCreate(passwordField, confirmField, submitButton) }
        }
        submitButton = button
        col.addRow(button)
        return scrolling(col)
    }

    private fun enrolView(): View {
        val reenrol = controller.mode == UnlockMode.REENROL
        val col = column()
        col.addView(titleView(if (reenrol) R.string.reenrol_title else R.string.enrol_title), matchWrap())
        col.addRow(bodyView(if (reenrol) R.string.reenrol_intro else R.string.enrol_intro))
        controller.notice?.let { col.addRow(bodyView(it.textRes())) }
        val password = secretEdit(R.string.password_hint)
        passwordField = password
        col.addRow(password)
        val button = Button(this).apply {
            setText(R.string.enrol_submit)
            setOnClickListener { submitEnrol(passwordField, submitButton) }
        }
        submitButton = button
        col.addRow(button)
        return scrolling(col)
    }

    private fun scrolling(col: LinearLayout): View =
        ScrollView(this).apply {
            addView(
                col,
                FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT),
            )
        }

    /** The two system settings the person turns on so the phone offers Ward wherever it asks. */
    private fun LinearLayout.addProviderRows() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            addRow(settingsButton(R.string.set_provider) { openProviderSettings() })
        }
        addRow(settingsButton(R.string.set_autofill) { openAutofillSettings() })
    }

    private fun settingsButton(label: Int, open: () -> Boolean): Button =
        Button(this).apply {
            setText(label)
            setOnClickListener {
                if (!open()) Toast.makeText(context, R.string.settings_missing, Toast.LENGTH_LONG).show()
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
            RowKind.LOGIN ->
                if (item.username.isEmpty()) item.title else getString(R.string.list_login_label, item.title, item.username)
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
            UnlockNotice.CREATE_MISSING -> R.string.create_missing
            UnlockNotice.CREATE_MISMATCH -> R.string.create_mismatch
            UnlockNotice.CREATE_WEAK -> R.string.create_weak
            UnlockNotice.CREATE_EXISTS -> R.string.create_exists
            UnlockNotice.CREATE_FAILED -> R.string.create_failed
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
        // Masked, one line, not saved and not offered to Autofill. Set neither line mode nor input type after this.
        SecretFields.harden(this)
    }

    private fun matchWrap(): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

    private fun LinearLayout.addRow(view: View) {
        addView(view, matchWrap().apply { topMargin = dp(12) })
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
