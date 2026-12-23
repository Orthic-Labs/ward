package com.orthiclabs.rightpass.android

import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.unlock.OperationThreads
import com.orthiclabs.rightkit.android.unlock.UnlockFailure
import com.orthiclabs.rightkit.android.unlock.VerifiedRunner
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * Base of the activities the system launches for the person to be verified: no screen of its own (see
 * `Theme.RightPass.Prompt`) and a worker thread for the native calls and the network. That a root key never outlives the
 * call it was released for is RightKit's [VerifiedRunner].
 */
internal abstract class PromptActivity : AppCompatActivity() {
    private val worker: ExecutorService = Executors.newSingleThreadExecutor()

    protected val threads: OperationThreads by lazy {
        OperationThreads(worker, { block -> runOnUiThread { block() } }, { isFinishing || isDestroyed })
    }

    protected val verified: VerifiedRunner<FragmentActivity> by lazy {
        VerifiedRunner(deviceUnlock(this), this, threads)
    }

    /** Runs [block] off the main thread. A task that arrives after the activity is gone is dropped. */
    protected fun background(block: () -> Unit) {
        try {
            worker.execute(block)
        } catch (e: RejectedExecutionException) {
            // The activity is finishing; nothing is waiting for the result.
        }
    }

    /** Runs [block] on the main thread unless the activity is already gone. */
    protected fun foreground(block: () -> Unit) {
        runOnUiThread {
            if (!isFinishing && !isDestroyed) block()
        }
    }

    protected fun tell(message: Int) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    }

    /** Explains an unlock failure to the person where they need it (not enrolled), and says nothing for a cancel. */
    protected fun explain(failure: UnlockFailure) {
        if (failure == UnlockFailure.NOT_ENROLLED || failure == UnlockFailure.INVALIDATED) tell(R.string.not_set_up)
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }
}
