package com.orthiclabs.rightpass.android

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** Which kind of row a list line is. */
internal enum class RowKind { CARD, ADDRESS }

/**
 * One row of the searchable list, read from a `nativeFillItems` answer. It holds no card number and no security code: the
 * engine never lists them. [searchText] is the lower-case text a search matches against.
 */
internal class ListItem(
    val kind: RowKind,
    val recordId: String,
    val addressId: String?,
    val title: String,
    val cardholder: String,
    val lastFour: String,
    val lines: List<String>,
) {
    val searchText: String = (listOf(title, cardholder, lastFour) + lines).joinToString(" ").lowercase(Locale.ROOT)
}

/** Reads and filters the list rows. Pure: no Android types, so it can be checked on the JVM. */
internal object ItemIndex {
    private val WHITESPACE = Regex("\\s+")

    /** The rows of a `nativeFillItems` answer. A member of an unknown shape is skipped, never guessed at. */
    fun parse(answer: JSONObject): List<ListItem> {
        val rows = ArrayList<ListItem>()
        val cards = answer.optJSONArray("cards") ?: JSONArray()
        for (i in 0 until cards.length()) {
            val card = cards.optJSONObject(i) ?: continue
            rows += ListItem(
                kind = RowKind.CARD,
                recordId = card.optString("record_id"),
                addressId = null,
                title = card.optString("title"),
                cardholder = card.optString("cardholder"),
                lastFour = card.optString("last_four"),
                lines = emptyList(),
            )
        }
        val addresses = answer.optJSONArray("addresses") ?: JSONArray()
        for (i in 0 until addresses.length()) {
            val address = addresses.optJSONObject(i) ?: continue
            val lines = address.optJSONArray("lines") ?: JSONArray()
            rows += ListItem(
                kind = RowKind.ADDRESS,
                recordId = address.optString("record_id"),
                addressId = address.optString("address_id"),
                title = address.optString("title"),
                cardholder = "",
                lastFour = "",
                lines = (0 until lines.length()).map { lines.optString(it) },
            )
        }
        return rows
    }

    /** The rows whose text contains every whitespace-separated term of [query], ignoring case. An empty query keeps all. */
    fun search(rows: List<ListItem>, query: String): List<ListItem> {
        val terms = query.lowercase(Locale.ROOT).split(WHITESPACE).filter { it.isNotEmpty() }
        if (terms.isEmpty()) return rows
        return rows.filter { row -> terms.all { row.searchText.contains(it) } }
    }
}
