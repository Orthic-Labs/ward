package com.orthiclabs.ward.android

import android.graphics.Typeface
import android.os.Build
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import com.orthiclabs.rightkit.android.launcher.LauncherMode
import com.orthiclabs.rightkit.android.launcher.LauncherRow
import com.orthiclabs.rightkit.android.launcher.UnlockPrompts
import com.orthiclabs.rightkit.android.launcher.VaultLauncherActivity
import com.orthiclabs.rightkit.android.unlock.SecretFields

/**
 * The launcher screen: signs up or in and creates the vault, shows its recovery code once, turns device unlock on (enrolment), unlocks and locks it, shows a searchable list of
 * the logins, cards and addresses in the vault, and opens the system screens where Ward is made the password and passkey provider.
 *
 * What is shown is decided in Rust; RightKit's [VaultLauncherActivity] carries it and owns the lifecycle and the capture
 * block. This activity owns the views and the app's strings.
 *
 * Passwords are Java Strings: they cannot be wiped, a limit of the platform, said in the README.
 */
internal class MainActivity : VaultLauncherActivity() {
    private var submitButton: Button? = null
    private var countView: TextView? = null
    private var resultAdapter: ArrayAdapter<String>? = null

    private val filterWatcher = object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
            driver.search(s?.toString().orEmpty())
            showRows()
        }
        override fun afterTextChanged(s: Editable?) = Unit
    }

    override fun unlockPrompts(): UnlockPrompts = UnlockPrompts(
        unlockTitle = getString(R.string.prompt_title_unlock),
        enrolTitle = getString(R.string.prompt_title_enrol),
        negative = getString(R.string.prompt_negative),
    )

    override fun screen(): View =
        when (driver.view.mode) {
            LauncherMode.BROKEN -> brokenView()
            LauncherMode.CREATE -> createView()
            LauncherMode.RECOVERY_CODE -> recoveryCodeView()
            LauncherMode.ENROL, LauncherMode.REENROL -> enrolView()
            LauncherMode.LOCKED -> lockedView()
            LauncherMode.UNLOCKED -> unlockedView()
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
        driver.view.notice?.let { col.addRow(bodyView(noticeRes(it))) }
        val button = Button(this).apply {
            setText(R.string.unlock_button)
            isEnabled = driver.canUnlock()
            setOnClickListener { driver.startUnlock() }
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
        driver.view.notice?.let { col.addRow(bodyView(noticeRes(it))) }
        val email = EditText(this).apply {
            setHint(R.string.email_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val account = secretEdit(R.string.account_password_hint)
        val existing = CheckBox(this).apply {
            setText(R.string.have_account)
            isChecked = driver.view.existingAccount
        }
        email.setText(driver.view.email)
        val totp = EditText(this).apply {
            setHint(R.string.totp_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_NUMBER
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val password = secretEdit(R.string.password_hint)
        val confirm = secretEdit(R.string.confirm_hint)
        totp.visibility = if (driver.view.totpNeeded) View.VISIBLE else View.GONE
        for (field in listOf(email, account, existing, totp, password, confirm)) col.addRow(field)
        val button = Button(this).apply {
            setText(R.string.create_submit)
            setOnClickListener {
                submitCreate(email, account, existing.isChecked, totp, password, confirm, submitButton)
            }
        }
        submitButton = button
        col.addRow(button)
        return scrolling(col)
    }

    private fun recoveryCodeView(): View {
        val col = column()
        col.addView(titleView(R.string.recovery_title), matchWrap())
        col.addRow(bodyView(R.string.recovery_intro))
        col.addRow(
            TextView(this).apply {
                text = driver.view.recoveryCode.orEmpty()
                textSize = 20f
                typeface = Typeface.MONOSPACE
            },
        )
        col.addRow(
            Button(this).apply {
                setText(R.string.recovery_kept)
                setOnClickListener { driver.recoveryCodeKept() }
            },
        )
        return scrolling(col)
    }

    private fun enrolView(): View {
        val reenrol = driver.view.mode == LauncherMode.REENROL
        val col = column()
        col.addView(titleView(if (reenrol) R.string.reenrol_title else R.string.enrol_title), matchWrap())
        col.addRow(bodyView(if (reenrol) R.string.reenrol_intro else R.string.enrol_intro))
        driver.view.notice?.let { col.addRow(bodyView(noticeRes(it))) }
        val password = secretEdit(R.string.password_hint)
        col.addRow(password)
        val button = Button(this).apply {
            setText(R.string.enrol_submit)
            setOnClickListener { submitEnrol(password, submitButton) }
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
                setOnClickListener { driver.lock() }
            },
        )
        col.addView(top, matchWrap())

        val search = EditText(this).apply {
            setHint(R.string.search_hint)
            isSingleLine = true
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
            setText(driver.view.query)
            addTextChangedListener(filterWatcher)
        }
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
        showRows()
        if (driver.view.total == 0) col.addRow(bodyView(R.string.list_empty))
        return col
    }

    /** Shows the rows the search left, and how many of all. */
    private fun showRows() {
        val adapter = resultAdapter ?: return
        adapter.clear()
        adapter.addAll(driver.view.rows.map { labelFor(it) })
        countView?.text = getString(R.string.list_count, driver.view.rows.size, driver.view.total)
    }

    private fun labelFor(row: LauncherRow): String =
        when (row.kind) {
            "card" -> getString(R.string.list_card_label, row.title, row.cardholder, row.lastFour)
            "address" -> getString(R.string.list_address_label, row.title, row.lines.joinToString(", "))
            else -> if (row.username.isEmpty()) row.title else getString(R.string.list_login_label, row.title, row.username)
        }

    /** The app's text for a notice code. */
    private fun noticeRes(code: String): Int =
        when (code) {
            "list_failed" -> R.string.list_failed
            "reenrol_invalidated" -> R.string.reenrol_invalidated
            "unlock_unavailable" -> R.string.unlock_unavailable
            "enrol_missing" -> R.string.enrol_missing
            "enrol_refused" -> R.string.enrol_refused
            "enrol_done" -> R.string.enrol_done
            "enrol_cancelled" -> R.string.enrol_cancelled
            "enrol_unavailable" -> R.string.enrol_unavailable
            "enrol_failed" -> R.string.enrol_failed
            "create_missing" -> R.string.create_missing
            "create_mismatch" -> R.string.create_mismatch
            "create_weak" -> R.string.create_weak
            "create_same_password" -> R.string.create_same_password
            "create_exists" -> R.string.create_exists
            "create_failed" -> R.string.create_failed
            "account_exists" -> R.string.account_exists
            "totp_required" -> R.string.totp_required
            "rate_limited" -> R.string.rate_limited
            "offline" -> R.string.offline
            "account_invalid" -> R.string.account_invalid
            "service_error" -> R.string.service_error
            "account_refused" -> R.string.account_refused
            "vault_elsewhere" -> R.string.vault_elsewhere
            else -> R.string.unlock_failed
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
