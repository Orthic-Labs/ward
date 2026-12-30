import Foundation

/// The words for what the core names by id. The same words as the desktop's (`src/copy/form.ts`, `health.ts`,
/// `migration.ts`).
enum WardItemWords {
    static func template(_ id: String, kind: String) -> String {
        templates[id] ?? templates[kind] ?? "Item"
    }

    static func field(_ name: String, label: String? = nil) -> String {
        if let label, !label.isEmpty { return label }
        if let known = fields[name] { return known }
        let words = name.replacingOccurrences(of: "_", with: " ")
        return words.prefix(1).uppercased() + words.dropFirst()
    }

    static func tab(_ kind: String) -> String { tabs[kind] ?? template(kind, kind: kind) }

    /// The sign before an item; a login shows its first letter.
    static func symbol(_ kind: String, template: String = "") -> String? {
        switch kind {
        case "login": return nil
        case "passkey": return "person.badge.key"
        case "card": return "creditcard"
        case "identity": return "person"
        case "note": return "doc.text"
        case "password": return "key"
        case "ssh_key", "api_credential": return "terminal"
        default: return template == "wifi" ? "wifi" : "tray.full"
        }
    }

    static func reason(_ id: String) -> String { reasons[id] ?? "Easy to guess" }

    private static let templates = [
        "login": "Website or app login", "passkey": "Passkey", "api_credential": "API credential",
        "ssh_key": "SSH key", "card": "Payment card", "note": "Secure note", "identity": "Identity",
        "password": "Password", "bank_account": "Bank account", "passport": "Passport",
        "driving_licence": "Driving licence", "software_licence": "Software licence", "wifi": "Wi-Fi network",
        "membership": "Membership", "insurance": "Insurance policy", "recovery_codes": "Recovery codes",
        "server": "Server", "database": "Database", "certificate": "Certificate",
        "federated_sign_in": "Sign in with another account", "crypto_wallet": "Crypto wallet",
        "medical_record": "Medical record", "record": "Record",
    ]

    private static let tabs = [
        "login": "Logins", "passkey": "Passkeys", "api_credential": "API credentials", "ssh_key": "SSH keys",
        "card": "Cards", "note": "Notes", "identity": "Identities", "password": "Passwords", "record": "Records",
    ]

    private static let fields = [
        "password": "Password", "totp_seed": "Authenticator key", "rp_id": "Passkey for", "user_name": "User name",
        "user_display_name": "Display name", "private_key": "Private key", "token": "Token", "endpoint": "Endpoint",
        "expires": "Expires", "public_key": "Public key", "fingerprint": "Fingerprint", "cardholder": "Name on card",
        "number": "Number", "expiry": "Expires", "cvc": "Security code", "pin": "PIN", "card_type": "Card type",
        "zipcode": "Postcode", "full_name": "Full name", "date_of_birth": "Date of birth", "email": "Email",
        "phone_number": "Phone number", "note": "Note", "network": "Network name", "security": "Security type",
        "line1": "Address", "line2": "Address, second line", "city": "City", "region": "State or region",
        "postal_code": "Postcode", "country": "Country",
    ]

    private static let reasons = [
        "too_short": "Too short", "few_character_classes": "Too few kinds of character",
        "common_password": "A common password", "keyboard_pattern": "A keyboard pattern",
        "sequence": "A predictable sequence", "repetition": "Repeated characters",
        "low_variety": "Few different characters", "contains_account_name": "Contains the account or site name",
    ]

    /// Files the core reads, by the app that makes them. The ones with a file password are not here: a phone cannot give
    /// it yet.
    static let imports: [(id: String, name: String)] = [
        ("apple_csv", "Apple Passwords (CSV)"), ("chrome_csv", "Chrome (CSV)"), ("1password_csv", "1Password (CSV)"),
        ("1password_1pux", "1Password (1PUX)"), ("bitwarden_json", "Bitwarden (JSON)"),
        ("bitwarden_csv", "Bitwarden (CSV)"), ("nordpass_csv", "NordPass (CSV)"), ("lastpass_csv", "LastPass (CSV)"),
        ("dashlane_csv", "Dashlane (CSV)"), ("proton_pass_json", "Proton Pass (JSON)"), ("keeper_csv", "Keeper (CSV)"),
        ("roboform_csv", "RoboForm (CSV)"), ("firefox_csv", "Firefox (CSV)"), ("edge_csv", "Microsoft Edge (CSV)"),
        ("brave_csv", "Brave (CSV)"), ("opera_csv", "Opera (CSV)"), ("keepass_xml", "KeePass (XML)"),
    ]
}
