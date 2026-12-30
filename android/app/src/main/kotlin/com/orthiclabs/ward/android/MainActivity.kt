package com.orthiclabs.ward.android

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.util.Base64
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
import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightkit.android.unlock.SecretFields
import com.orthiclabs.rightkit.android.vault.NativeVaultEngine
import org.json.JSONObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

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
    private enum class OnboardingMode { CREATE, SIGN_IN, PAIR, RECOVER }

    private companion object {
        const val CF_CLIENT_ID = "3263a35d60a3f79480a79b8ad79e90bf"
        const val CF_REDIRECT_URI = "ward://cloudflare"

        // The pairing is Rust's and lives as long as the process, so what it last drew does too: a rotated screen is a
        // new activity. Main thread only.
        var pairScreen: String? = null
        var pairCode = ""
        var pairBusy = false

        /** Moves on every cancel: an answer asked for before it is not drawn. */
        var pairRun = 0
    }

    private val accountWorker: ExecutorService = Executors.newSingleThreadExecutor()
    private val syncStore: AndroidSyncStore by lazy { AndroidSyncStore(applicationContext) }
    private var onboardingMode: OnboardingMode = OnboardingMode.CREATE
    private var accountNotice: String? = null
    private var syncStatusText: String? = null
    private val cfPending: CloudflarePendingStore by lazy { CloudflarePendingStore(applicationContext) }
    private var cfProof: String? = null
    private var rotatedRecoveryCode: String? = null
    private var submitButton: Button? = null
    private var countView: TextView? = null
    private var resultAdapter: ArrayAdapter<String>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (pairScreen != null) {
            onboardingMode = OnboardingMode.PAIR
            stateChanged()
        }
        handleOAuthIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleOAuthIntent(intent)
    }

    private fun handleOAuthIntent(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme != "ward" || uri.host != "cloudflare") return
        // A recreated activity gets the same intent again.
        intent?.data = null
        val pending = cfPending.load() ?: return
        val proof = NativeVaultEngine.cloudflareFinish(uri.toString(), pending).okText("proof")
        onboardingMode = OnboardingMode.RECOVER
        cfProof = proof
        if (proof != null) {
            // Kept after a refusal, so that another app's link cannot end a sign-in that is still open.
            cfPending.clear()
            accountNotice = null
        } else {
            accountNotice = getString(R.string.cf_oauth_failed)
        }
        stateChanged()
    }

    private fun startCloudflareSignIn() {
        cfProof = null
        val begun = NativeVaultEngine.cloudflareBegin(CF_CLIENT_ID, CF_REDIRECT_URI)
        val url = begun.okText("url")
        val pending = begun.okText("pending")
        if (url == null || pending == null || !cfPending.save(pending)) {
            accountNotice = getString(R.string.cf_start_failed)
        } else {
            accountNotice = null
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: ActivityNotFoundException) {
                cfPending.clear()
                accountNotice = getString(R.string.cf_oauth_no_browser)
            }
        }
        stateChanged()
    }

    override fun onDestroy() {
        accountWorker.shutdown()
        super.onDestroy()
    }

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

    override fun screen(): View {
        if (rotatedRecoveryCode != null) return rotatedRecoveryView()
        return when (driver.view.mode) {
            LauncherMode.BROKEN -> brokenView()
            LauncherMode.CREATE -> onboardingView()
            LauncherMode.RECOVERY_CODE -> recoveryCodeView()
            LauncherMode.ENROL, LauncherMode.REENROL -> enrolView()
            LauncherMode.LOCKED -> lockedView()
            LauncherMode.UNLOCKED -> unlockedView()
        }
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

    private fun onboardingView(): View =
        when (onboardingMode) {
            OnboardingMode.CREATE -> createView()
            OnboardingMode.SIGN_IN -> signInView()
            OnboardingMode.PAIR -> pairView()
            OnboardingMode.RECOVER -> recoverView()
        }

    private fun onboardingTabs(): LinearLayout {
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val tabs = listOf(
            OnboardingMode.CREATE to R.string.tab_create,
            OnboardingMode.SIGN_IN to R.string.tab_sign_in,
            OnboardingMode.PAIR to R.string.tab_pair,
            OnboardingMode.RECOVER to R.string.tab_recover,
        )
        for ((mode, label) in tabs) {
            bar.addView(
                Button(this).apply {
                    setText(label)
                    isEnabled = onboardingMode != mode
                    setOnClickListener {
                        onboardingMode = mode
                        accountNotice = null
                        stateChanged()
                    }
                },
                LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
            )
        }
        return bar
    }

    private fun createView(): View {
        val col = column()
        col.addView(onboardingTabs(), matchWrap())
        col.addRow(titleView(R.string.create_title))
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

    private fun signInView(): View {
        val col = column()
        col.addView(onboardingTabs(), matchWrap())
        col.addRow(titleView(R.string.sign_in_title))
        col.addRow(bodyView(R.string.sign_in_intro))
        accountNotice?.let { col.addRow(textBodyView(it)) }
        val email = EditText(this).apply {
            setHint(R.string.email_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val account = secretEdit(R.string.account_password_hint)
        val totp = EditText(this).apply {
            setHint(R.string.totp_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_NUMBER
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val master = secretEdit(R.string.password_hint)
        for (field in listOf(email, account, totp, master)) col.addRow(field)
        val button = Button(this).apply {
            setText(R.string.sign_in_submit)
            setOnClickListener {
                val requestJson = JSONObject()
                    .put("email", email.text?.toString().orEmpty())
                    .put("totp", totp.text?.toString().orEmpty())
                    .toString()
                val accountPassword = SecretFields.take(account)
                val masterPassword = SecretFields.take(master)
                isEnabled = false
                accountWorker.execute {
                    val reply = NativeVaultEngine.accountSignIn(requestJson, accountPassword, masterPassword)
                    if (reply.ok) {
                        persistAndSyncEnrolled(reply.json, oldRecoveryCode = null, newRecoveryCode = null)
                    }
                    runOnUiThread {
                        if (gone) return@runOnUiThread
                        if (reply.ok) {
                            accountNotice = null
                            onboardingMode = OnboardingMode.CREATE
                            driver.start(libraryMatches = NativeVaultEngine.abiMatches)
                        } else {
                            accountNotice = getString(R.string.sign_in_failed)
                            stateChanged()
                        }
                    }
                }
            }
        }
        col.addRow(button)
        return scrolling(col)
    }

    /** Joining with another device's invitation: paste it, then compare the codes on the two screens. */
    private fun pairView(): View {
        val col = column()
        col.addView(onboardingTabs(), matchWrap())
        col.addRow(titleView(R.string.pair_title))
        col.addRow(bodyView(R.string.pair_intro))
        accountNotice?.let { col.addRow(textBodyView(it)) }
        when (pairScreen) {
            null -> col.addPairStartRows()
            "confirm_code" -> {
                col.addRow(
                    TextView(this).apply {
                        text = pairCode
                        textSize = 28f
                        typeface = Typeface.MONOSPACE
                    },
                )
                val typed = EditText(this).apply {
                    setHint(R.string.pair_code_hint)
                    isSingleLine = true
                    inputType = InputType.TYPE_CLASS_NUMBER
                    setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
                }
                col.addRow(typed)
                col.addRow(
                    pairButton(R.string.pair_confirm) {
                        val code = typed.text?.toString().orEmpty().trim()
                        if (code.isNotEmpty()) stepPairing(code)
                    },
                )
                col.addRow(pairButton(R.string.pair_cancel, always = true) { cancelPairing() })
            }
            else -> {
                col.addRow(bodyView(R.string.pair_waiting))
                col.addRow(pairButton(R.string.pair_check) { stepPairing(null) })
                col.addRow(pairButton(R.string.pair_cancel, always = true) { cancelPairing() })
            }
        }
        return scrolling(col)
    }

    private fun LinearLayout.addPairStartRows() {
        val email = EditText(context).apply {
            setHint(R.string.email_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val account = secretEdit(R.string.account_password_hint)
        val totp = EditText(context).apply {
            setHint(R.string.totp_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_NUMBER
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val invitation = EditText(context).apply {
            setHint(R.string.pair_invitation_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        for (field in listOf(email, account, totp, invitation)) addRow(field)
        addRow(
            pairButton(R.string.pair_start) {
                val address = email.text?.toString().orEmpty().trim()
                val pasted = invitation.text?.toString().orEmpty().trim()
                if (address.isEmpty() || pasted.isEmpty()) {
                    accountNotice = getString(R.string.pair_missing)
                    stateChanged()
                    return@pairButton
                }
                val accountPassword = SecretFields.take(account)
                val code = totp.text?.toString().orEmpty()
                runPairing { NativeVaultEngine.joinBegin(address, accountPassword, code, pasted) }
            },
        )
    }

    private fun pairButton(label: Int, always: Boolean = false, press: () -> Unit): Button =
        Button(this).apply {
            setText(label)
            isEnabled = always || !pairBusy
            setOnClickListener { press() }
        }

    private fun stepPairing(code: String?) = runPairing { NativeVaultEngine.joinStep(code) }

    private fun cancelPairing() {
        pairScreen = null
        accountNotice = null
        pairRun += 1
        pairBusy = false
        // Here and not on the worker, where it would wait for the running step or end a pairing begun after it. It makes
        // no request.
        NativeVaultEngine.joinClose()
        stateChanged()
    }

    /**
     * One pairing call off the main thread, then the screen Rust names. A refused step that names an `open_screen` is
     * still open; anything else refused is over.
     */
    private fun runPairing(call: () -> NativeCall) {
        if (pairBusy) return
        pairBusy = true
        accountNotice = null
        stateChanged()
        val run = pairRun
        accountWorker.execute {
            val reply = call()
            val refused = reply.okText("screen") == "refused"
            val shown = reply.okText(if (refused) "open_screen" else "screen")
            if (shown == "done") {
                // Kept before anything is drawn: this device is now on the account's list.
                persistAndSyncEnrolled(reply.json, oldRecoveryCode = null, newRecoveryCode = null)
            }
            runOnUiThread {
                // An install that finished before the cancel stands; every other late answer is dropped.
                if (run != pairRun && shown != "done") return@runOnUiThread
                pairBusy = false
                pairScreen = shown.takeIf { it != "done" && it != "closed" }
                if (shown == "confirm_code") {
                    pairCode = reply.okText(if (refused) "pairing_code" else "code").orEmpty()
                }
                if (gone) return@runOnUiThread
                if (shown == "done") {
                    onboardingMode = OnboardingMode.CREATE
                    driver.start(libraryMatches = NativeVaultEngine.abiMatches)
                } else {
                    accountNotice = when {
                        refused && shown == null -> getString(R.string.pair_failed)
                        refused -> getString(pairFailure(reply.okText("code").orEmpty()))
                        !reply.ok -> getString(pairFailure(reply.error))
                        else -> null
                    }
                    stateChanged()
                }
            }
        }
    }

    private fun pairFailure(error: String): Int =
        when (error) {
            "verification_required" -> R.string.pair_wrong_code
            "unreachable" -> R.string.offline
            "totp_required" -> R.string.totp_required
            "vault_exists" -> R.string.create_exists
            else -> R.string.pair_failed
        }

    private fun recoverView(): View {
        val col = column()
        col.addView(onboardingTabs(), matchWrap())
        col.addRow(titleView(R.string.recover_title))
        col.addRow(bodyView(R.string.recover_intro))
        accountNotice?.let { col.addRow(textBodyView(it)) }
        val proveButton = Button(this).apply {
            setText(if (cfProof == null) R.string.cf_prove_button else R.string.cf_reprove_button)
            setOnClickListener { startCloudflareSignIn() }
        }
        col.addRow(proveButton)
        if (cfProof != null) {
            col.addRow(bodyView(R.string.cf_proved_status))
        }
        val recoveryCode = secretEdit(R.string.recovery_code_hint)
        val newPassword = secretEdit(R.string.new_password_hint)
        val confirm = secretEdit(R.string.confirm_new_password_hint)
        for (field in listOf(recoveryCode, newPassword, confirm)) {
            col.addRow(field)
        }
        val button = Button(this).apply {
            setText(R.string.recover_submit)
            isEnabled = cfProof != null
            setOnClickListener {
                val proof = cfProof
                if (proof == null) {
                    accountNotice = getString(R.string.cf_prove_required)
                    stateChanged()
                    return@setOnClickListener
                }
                val code = SecretFields.take(recoveryCode)
                val nextPassword = SecretFields.take(newPassword)
                val nextConfirm = SecretFields.take(confirm)
                if (nextPassword != nextConfirm) {
                    accountNotice = getString(R.string.create_mismatch)
                    stateChanged()
                    return@setOnClickListener
                }
                cfProof = null
                isEnabled = false
                accountWorker.execute {
                    val reply = NativeVaultEngine.accountRecover(proof, code, nextPassword)
                    val rotated = reply.json.optString("new_recovery_code")
                    if (reply.ok) {
                        persistAndSyncEnrolled(
                            reply.json,
                            oldRecoveryCode = code,
                            newRecoveryCode = rotated.ifEmpty { null },
                        )
                    }
                    runOnUiThread {
                        if (gone) return@runOnUiThread
                        if (reply.ok) {
                            accountNotice = null
                            if (rotated.isNotEmpty()) {
                                rotatedRecoveryCode = rotated
                                stateChanged()
                            } else {
                                onboardingMode = OnboardingMode.CREATE
                                driver.start(libraryMatches = NativeVaultEngine.abiMatches)
                            }
                        } else {
                            accountNotice = getString(R.string.recover_failed)
                            stateChanged()
                        }
                    }
                }
            }
        }
        col.addRow(button)
        col.addReplaceLoginRows()
        return scrolling(col)
    }

    /** A forgotten Ward login, apart from the master password: the Cloudflare proof alone replaces it. */
    private fun LinearLayout.addReplaceLoginRows() {
        addRow(titleView(R.string.replace_login_title))
        addRow(bodyView(R.string.replace_login_intro))
        val email = EditText(context).apply {
            setHint(R.string.new_email_hint)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO)
        }
        val account = secretEdit(R.string.new_account_password_hint)
        addRow(email)
        addRow(account)
        val button = Button(context).apply {
            setText(R.string.replace_login_submit)
            isEnabled = cfProof != null
            setOnClickListener {
                val proof = cfProof ?: return@setOnClickListener
                val address = email.text?.toString().orEmpty().trim()
                val accountPassword = SecretFields.take(account)
                if (address.isEmpty() || accountPassword.isEmpty()) {
                    accountNotice = getString(R.string.replace_login_missing)
                    stateChanged()
                    return@setOnClickListener
                }
                // The proof's code is good once.
                cfProof = null
                isEnabled = false
                accountWorker.execute {
                    val reply = NativeVaultEngine.recoverBindEmail(proof, address, accountPassword)
                    runOnUiThread {
                        if (gone) return@runOnUiThread
                        accountNotice = getString(
                            if (reply.ok) R.string.replace_login_done else R.string.replace_login_failed,
                        )
                        stateChanged()
                    }
                }
            }
        }
        addRow(button)
    }

    /** Save device sync credentials under AndroidKeyStore and run the first Mirror sync pass. */
    private fun persistAndSyncEnrolled(
        enrolled: JSONObject?,
        oldRecoveryCode: String?,
        newRecoveryCode: String?,
    ) {
        if (enrolled == null) return
        val accountId = enrolled.optString("account_id", "")
        val workerOrigin = enrolled.optString("worker_origin", "")
        val signSeedB64 = enrolled.optString("sign_seed_b64", "")
        val encSeedB64 = enrolled.optString("enc_seed_b64", "")
        val rootKeyB64 = enrolled.optString("root_key_b64", "")
        if (accountId.isEmpty() || workerOrigin.isEmpty() || signSeedB64.isEmpty() || encSeedB64.isEmpty()) return
        val state = AndroidSyncStore.SyncState(
            accountId = accountId,
            workerOrigin = workerOrigin,
            signSeedB64 = signSeedB64,
            encSeedB64 = encSeedB64,
            pendingOldCode = oldRecoveryCode?.takeIf { it.isNotEmpty() },
            pendingNewCode = newRecoveryCode?.takeIf { it.isNotEmpty() },
        )
        syncStore.save(state)
        if (rootKeyB64.isEmpty()) return
        val rootKey = try {
            Base64.decode(rootKeyB64, Base64.NO_WRAP)
        } catch (_: Exception) {
            return
        }
        try {
            runSyncPassLocked(state, rootKey, manual = false)
        } finally {
            rootKey.fill(0)
        }
    }

    private fun runSyncPassLocked(state: AndroidSyncStore.SyncState, rootKey: ByteArray, manual: Boolean): Boolean {
        val seeds = state.deviceSeeds() ?: return false
        try {
            val req = JSONObject()
                .put("account_id", state.accountId)
                .put("worker_origin", state.workerOrigin)
                .put("manual", manual)
                .put("now_ms", System.currentTimeMillis())
            if (!state.pendingOldCode.isNullOrEmpty() && !state.pendingNewCode.isNullOrEmpty()) {
                req.put(
                    "recovery",
                    JSONObject()
                        .put("old_code", state.pendingOldCode)
                        .put("new_code", state.pendingNewCode),
                )
            }
            val reply = NativeVaultEngine.syncPass(rootKey, seeds, req.toString())
            if (!reply.ok) {
                syncStatusText = getString(R.string.sync_failed)
                return false
            }
            val body = reply.json
            if (body?.optBoolean("recovered", false) == true) {
                syncStore.clearPendingRecovery()
            }
            if (body?.optBoolean("revoked", false) == true) {
                NativeVaultEngine.accountWipe()
                syncStore.clear()
                syncStatusText = getString(R.string.sync_revoked)
                return false
            }
            syncStatusText = getString(R.string.sync_done)
            return true
        } finally {
            seeds.fill(0)
        }
    }

    private fun startManualSync() {
        val state = syncStore.load()
        if (state == null) {
            syncStatusText = getString(R.string.sync_not_configured)
            stateChanged()
            return
        }
        createUnlockDevice().unlock(
            activity = this,
            title = getString(R.string.prompt_title_unlock),
            subtitle = getString(R.string.sync_button),
            negative = getString(R.string.prompt_negative),
            onKey = { key ->
                accountWorker.execute {
                    val ok = try {
                        runSyncPassLocked(state, key, manual = true)
                    } finally {
                        key.fill(0)
                    }
                    runOnUiThread {
                        if (gone) return@runOnUiThread
                        if (!ok && syncStore.load() == null) {
                            onboardingMode = OnboardingMode.CREATE
                            driver.start(libraryMatches = NativeVaultEngine.abiMatches)
                        } else {
                            stateChanged()
                        }
                    }
                }
            },
            onFailure = {
                syncStatusText = getString(R.string.sync_failed)
                stateChanged()
            },
        )
    }

    private fun rotatedRecoveryView(): View {
        val col = column()
        col.addView(titleView(R.string.rotated_recovery_title), matchWrap())
        col.addRow(bodyView(R.string.rotated_recovery_intro))
        col.addRow(
            TextView(this).apply {
                text = rotatedRecoveryCode.orEmpty()
                textSize = 20f
                typeface = Typeface.MONOSPACE
            },
        )
        col.addRow(
            Button(this).apply {
                setText(R.string.recovery_kept)
                setOnClickListener {
                    rotatedRecoveryCode = null
                    onboardingMode = OnboardingMode.CREATE
                    driver.start(libraryMatches = NativeVaultEngine.abiMatches)
                }
            },
        )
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
                setText(R.string.sync_button)
                setOnClickListener { startManualSync() }
            },
        )
        top.addView(
            Button(this).apply {
                setText(R.string.lock_button)
                setOnClickListener { driver.lock() }
            },
        )
        top.addView(
            Button(this).apply {
                setText(R.string.sign_out_button)
                setOnClickListener {
                    accountWorker.execute {
                        NativeVaultEngine.accountWipe()
                        syncStore.clear()
                        runOnUiThread {
                            if (gone) return@runOnUiThread
                            syncStatusText = null
                            onboardingMode = OnboardingMode.CREATE
                            driver.start(libraryMatches = NativeVaultEngine.abiMatches)
                        }
                    }
                }
            },
        )
        col.addView(top, matchWrap())
        syncStatusText?.let { col.addRow(textBodyView(it)) }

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

    private fun textBodyView(text: String): TextView = TextView(this).apply {
        this.text = text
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
