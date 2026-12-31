#if canImport(AuthenticationServices) && canImport(LocalAuthentication) && !os(watchOS)
import RightKitVaultProvider
import RightKitVaultProviderFFI
import SwiftUI
import UniformTypeIdentifiers

typealias WardItems = VaultItemsModel<VaultCopyFFI>

/// Every item of the vault. What is listed, found and counted is the core's; this draws it.
@available(iOS 17.0, macOS 14.0, *)
struct WardItemsView: View {
    @Bindable var items: WardItems
    @Bindable var session: VaultSessionLockController
    let phoneSync: VaultPhoneSync

    @State private var text = ""
    @State private var kind: String?
    @State private var folder: String?
    @State private var rows: [VaultItemsPage.Row] = []
    @State private var problem = false
    @State private var loaded = false
    @State private var sheet: Sheet?
    @State private var changes = 0
    @Environment(\.dynamicTypeSize) private var typeSize

    private enum Sheet: Identifiable {
        case new, checkUp, trash, importing
        var id: Self { self }
    }

    private struct Asked: Equatable {
        let text: String, kind: String?, folder: String?, changes: Int, synced: Date?
    }

    private var asked: Asked {
        Asked(text: text, kind: kind, folder: folder, changes: changes, synced: phoneSync.syncedAt)
    }

    private var searchPlace: SearchFieldPlacement {
        #if os(iOS)
        return .navigationBarDrawer(displayMode: .always)
        #else
        return .automatic
        #endif
    }

    private var narrowed: Bool { !text.isEmpty || kind != nil || folder != nil }

    var body: some View {
        NavigationStack {
            List {
                if !narrowed {
                    WardDeviceUnlockOffer(session: session)
                    WardAutoFillOffer()
                }
                ForEach(rows) { row in
                    NavigationLink {
                        WardItemView(id: row.id, title: row.title, kind: row.kind, items: items, session: session,
                                     changed: { changes += 1 })
                    } label: {
                        label(row)
                    }
                    .wardCard()
                }
                if let page = items.page, page.more > 0 {
                    Button("Show more") { Task { await load(from: rows.count) } }
                        .frame(minHeight: 44)
                        .wardCard()
                }
            }
            .wardList()
            .safeAreaInset(edge: .bottom) { WardSyncTrouble(phoneSync: phoneSync) }
            .searchable(text: $text, placement: searchPlace, prompt: "Search your vault")
            .overlay { if rows.isEmpty { nothing } }
            .navigationTitle(title)
            #if os(iOS)
            .toolbarTitleDisplayMode(.inlineLarge)
            #endif
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    more
                    Button("Lock", systemImage: "lock.open") { Task { await session.lock() } }
                    Button("New item", systemImage: "plus") { sheet = .new }
                }
            }
            .tint(WardColor.ink)
            .refreshable { await phoneSync.sync(manual: true) }
            .task(id: asked) {
                // Typing goes on: only what it ends on is asked for.
                if !text.isEmpty { try? await Task.sleep(for: .milliseconds(150)) }
                guard !Task.isCancelled else { return }
                await load(from: 0)
            }
            .sheet(item: $sheet) { sheet in
                switch sheet {
                case .new: WardNewItemSheet(items: items, folder: folder) { changes += 1 }
                case .checkUp: WardCheckUpSheet(items: items, session: session) { changes += 1 }
                case .trash: WardTrashSheet(items: items) { changes += 1 }
                case .importing: WardImportSheet(items: items) { changes += 1 }
                }
            }
        }
    }

    private var title: String {
        if let folder, let name = items.page?.folders.first(where: { $0.id == folder })?.name { return name }
        if let kind { return WardItemWords.tab(kind) }
        return "Vault"
    }

    private var more: some View {
        Menu("More", systemImage: "line.3.horizontal.decrease.circle") {
            if let page = items.page {
                Picker("Kind", selection: $kind) {
                    ForEach(page.tabs, id: \.kind) { tab in
                        Text("\(tab.kind.map(WardItemWords.tab) ?? "All items") (\(tab.count))").tag(tab.kind)
                    }
                }
                if page.folders.count > 1 {
                    Picker("Folder", selection: $folder) {
                        Text("All folders").tag(String?.none)
                        ForEach(page.folders, id: \.id) { Text("\($0.name) (\($0.count))").tag(String?.some($0.id)) }
                    }
                }
            }
            Section {
                Button("Check passwords", systemImage: "checkmark.shield") { sheet = .checkUp }
                Button("Import", systemImage: "square.and.arrow.down") { sheet = .importing }
                Button("Trash (\(items.page?.trashed ?? 0))", systemImage: "trash") { sheet = .trash }
            }
        }
    }

    private func label(_ row: VaultItemsPage.Row) -> some View {
        let below = row.username.flatMap { $0.isEmpty ? nil : $0 } ?? row.origin.map(WardItemView.host)
            ?? (row.kind == "login" ? "" : WardItemWords.template(row.kind, kind: row.kind))
        return HStack(spacing: 12) {
            WardTile(title: row.title, symbol: WardItemWords.symbol(row.kind))
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title).font(.body.weight(.semibold)).foregroundStyle(WardColor.ink)
                if !below.isEmpty { Text(below).font(.footnote).foregroundStyle(WardColor.ink2) }
            }
            .lineLimit(typeSize.isAccessibilitySize ? nil : 1)
            if row.favorite == true {
                Spacer(minLength: 0)
                Image(systemName: "star.fill")
                    .font(.footnote)
                    .foregroundStyle(WardColor.ink2)
                    .accessibilityLabel("Favourite")
            }
        }
        .frame(minHeight: 44)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var nothing: some View {
        if !loaded {
            ProgressView()
        } else if problem {
            WardNothing(title: "Your items could not be read", text: "Your vault is still on this iPhone.",
                        action: "Try again") { changes += 1 }
        } else if narrowed {
            ContentUnavailableView.search(text: text)
        } else {
            VStack(spacing: 10) {
                WardNothing(title: "Nothing here yet",
                            text: "Add an item, or bring everything over from another password manager.",
                            action: "Add an item") { sheet = .new }
                Button("Import") { sheet = .importing }
                    .buttonStyle(WardButtonStyle(role: .quiet))
                    .frame(maxWidth: 220)
            }
        }
    }

    private func load(from offset: Int) async {
        do {
            try await items.browse(text: text, kind: kind, folder: folder, offset: offset)
            guard let page = items.page, !Task.isCancelled else { return }
            rows = offset == 0 ? page.rows : rows + page.rows
            problem = false
        } catch {
            guard !Task.isCancelled else { return }
            rows = []
            problem = true
        }
        loaded = true
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct WardNothing: View {
    let title: String
    let text: String
    var action: String?
    var act: () -> Void = {}

    var body: some View {
        VStack(spacing: 14) {
            Text(title).font(.wardTitle)
            Text(text).font(.callout).foregroundStyle(WardColor.ink2)
            if let action { Button(action, action: act).buttonStyle(WardButtonStyle()).frame(maxWidth: 220) }
        }
        .multilineTextAlignment(.center)
        .foregroundStyle(WardColor.ink)
        .padding(.horizontal, 32)
    }
}

/// One item: its values, and what can be done with it.
@available(iOS 17.0, macOS 14.0, *)
struct WardItemView: View {
    let id: String
    let title: String
    let kind: String
    @Bindable var items: WardItems
    let session: VaultSessionLockController
    let changed: () -> Void

    @State private var problem: String?
    @State private var code: WardOneTimeCode?
    /// The item has a code, and it could not be worked out.
    @State private var codeFailed = false
    @State private var copying: String?
    @State private var editing = false
    @State private var askTrash = false
    @Environment(\.openURL) private var openURL
    @Environment(\.dismiss) private var dismiss

    private var item: VaultItemDetail? { items.detail.flatMap { $0.id == id ? $0 : nil } }

    var body: some View {
        List {
            Section {
                VStack(spacing: 8) {
                    WardTile(title: item?.title ?? title,
                             symbol: WardItemWords.symbol(kind, template: item?.template ?? ""), size: 52)
                    Text(item?.title ?? title).font(.title2.bold()).multilineTextAlignment(.center)
                    Text(WardItemWords.template(item?.template ?? "", kind: kind))
                        .font(.footnote)
                        .foregroundStyle(WardColor.ink2)
                }
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
            }
            if let item {
                values(item).wardCard()
                Section {
                    Button("Move to Trash", role: .destructive) { askTrash = true }.foregroundStyle(WardColor.bad)
                } footer: {
                    let changed = Date(timeIntervalSince1970: TimeInterval(item.updatedAt))
                    Text("Changed \(changed.formatted(date: .abbreviated, time: .shortened))")
                }
                .wardCard()
            }
            if let problem { Section { Text(problem).foregroundStyle(WardColor.bad) }.wardCard() }
        }
        .wardList()
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .navigationTitle("")
        .toolbar {
            ToolbarItem(placement: .primaryAction) { Button("Edit") { editing = true }.disabled(item == nil) }
        }
        .confirmationDialog("Move \(title) to Trash?", isPresented: $askTrash, titleVisibility: .visible) {
            Button("Move to Trash", role: .destructive) { trash() }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("You can restore it from Trash for 30 days.")
        }
        .sheet(isPresented: $editing, onDismiss: { Task { await open() } }) {
            WardEditItemSheet(id: id, items: items, saved: changed)
        }
        .task { await open() }
        .onDisappear {
            if !editing { items.hideSecrets() }
            code = nil
        }
    }

    @ViewBuilder
    private func values(_ item: VaultItemDetail) -> some View {
        Section {
            if let username = item.username, !username.isEmpty { plain("Username", username) }
            ForEach(item.secrets.filter { !hasCode($0, item) }, id: \.name) { secret($0) }
            if let code {
                WardValueRow(label: "One-time code") {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(code.spaced).font(.wardCode)
                        TimelineView(.periodic(from: .now, by: 1)) { time in
                            Text("\(max(0, Int(code.until.timeIntervalSince(time.date).rounded()))) s left")
                                .font(.footnote)
                                .foregroundStyle(WardColor.ink2)
                        }
                    }
                } actions: {
                    WardCopyButton(what: "one-time code") { code.code }
                }
            } else if codeFailed {
                WardValueRow(label: "One-time code") {
                    Text("The code could not be read.").foregroundStyle(WardColor.bad)
                } actions: {
                    Button("Try again") { Task { await readCode(item) } }
                }
            }
            ForEach(item.fields.filter { !$0.value.isEmpty }, id: \.name) { field in
                plain(Self.label(field.name, field.label), field.value)
            }
            ForEach(item.origins, id: \.self) { origin in
                WardValueRow(label: "Website") { Text(Self.host(origin)) } actions: {
                    if let url = URL(string: origin), url.scheme == "https" { Button("Open") { openURL(url) } }
                }
            }
        }
        // Read when the page opens and again when each code runs out. No row without a code.
        .task(id: item.updatedAt) {
            guard item.secrets.contains(where: { hasCode($0, item) }) else {
                (code, codeFailed) = (nil, false)
                return
            }
            await readCode(item)
        }
        .task(id: code?.until) {
            guard let until = code?.until else { return }
            try? await Task.sleep(for: .seconds(max(1, until.timeIntervalSinceNow)))
            if !Task.isCancelled { await readCode(item) }
        }
    }

    private func readCode(_ item: VaultItemDetail) async {
        let read = await WardOneTimeCode.read(recordID: item.id, origin: item.origins.first, session: session)
        guard !Task.isCancelled else { return }
        code = read
        codeFailed = read == nil
    }

    /// The seed of a code that is shown is not shown beside it.
    private func hasCode(_ secret: VaultItemDetail.Secret, _ item: VaultItemDetail) -> Bool {
        secret.name == "totp_seed" && !item.origins.isEmpty
    }

    private func plain(_ label: String, _ value: String) -> some View {
        WardValueRow(label: label) { Text(value) } actions: { WardCopyButton(what: label.lowercased()) { value } }
    }

    private func secret(_ secret: VaultItemDetail.Secret) -> some View {
        let label = WardItemWords.field(secret.name, label: secret.label)
        let shown = copying == secret.name ? nil : items.revealed[secret.name]
        return WardValueRow(label: label) {
            if let shown {
                Text(shown).font(.body.monospaced())
            } else {
                WardLine()
                    .stroke(WardColor.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .frame(width: 96, height: 18)
                    .accessibilityLabel("Hidden")
            }
        } actions: {
            if secret.revealable {
                Button(shown == nil ? "Show" : "Hide") {
                    if shown == nil { Task { await reveal(secret.name) } } else { items.hideSecrets() }
                }
                .accessibilityLabel("\(shown == nil ? "Show" : "Hide") \(label.lowercased())")
                // Copied without being shown, and taken out of memory again.
                WardCopyButton(what: label.lowercased()) {
                    if let shown { return shown }
                    copying = secret.name
                    defer {
                        items.hideSecrets()
                        copying = nil
                    }
                    await reveal(secret.name)
                    return items.revealed[secret.name]
                }
            }
        }
    }

    private func open() async {
        do {
            try await items.open(id)
            problem = nil
        } catch {
            guard !Task.isCancelled else { return }
            problem = "This item could not be read. It may have been removed on another device."
        }
    }

    private func reveal(_ name: String) async {
        do {
            try await items.reveal(name)
            problem = nil
        } catch {
            problem = "That could not be shown. Try again."
        }
    }

    private func trash() {
        Task {
            do {
                try await items.trash(id)
                changed()
                dismiss()
            } catch {
                problem = "It was not moved to Trash. Try again."
            }
        }
    }

    static func host(_ origin: String) -> String { URL(string: origin)?.host() ?? origin }

    /// `address.<id>.<part>` is read by its part.
    static func label(_ name: String, _ label: String?) -> String {
        WardItemWords.field(name.split(separator: ".").last.map(String.init) ?? name, label: label)
    }
}

/// What can be made, then its form.
@available(iOS 17.0, macOS 14.0, *)
private struct WardNewItemSheet: View {
    @Bindable var items: WardItems
    let folder: String?
    let saved: () -> Void
    @State private var forms: [VaultItemForm] = []
    @State private var problem = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List(forms.filter(\.editable), id: \.template) { form in
                NavigationLink {
                    WardItemForm(form: form, stored: nil, folder: folder, items: items) {
                        saved()
                        dismiss()
                    }
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: WardItemWords.symbol(form.kind, template: form.template) ?? "globe")
                            .frame(width: 28)
                            .accessibilityHidden(true)
                        Text(WardItemWords.template(form.template, kind: form.kind))
                    }
                    .frame(minHeight: 44)
                }
                .wardCard()
            }
            .wardList()
            .overlay {
                if problem { WardNothing(title: "This list could not be read", text: "Close it and try again.") }
            }
            .navigationTitle("New item")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .task {
                do { forms = try await items.forms() } catch { problem = true }
            }
        }
        .tint(WardColor.ink)
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardEditItemSheet: View {
    let id: String
    @Bindable var items: WardItems
    let saved: () -> Void
    @State private var form: VaultItemForm?
    @State private var stored: VaultItemDetail?
    @State private var problem = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if let form, let stored {
                    WardItemForm(form: form, stored: stored, folder: nil, items: items) {
                        saved()
                        dismiss()
                    }
                } else if problem {
                    WardNothing(title: "This item could not be read", text: "Close it and try again.")
                } else {
                    ProgressView()
                }
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .task {
                do {
                    let read = try await items.form(id)
                    if items.detail?.id != id { try await items.open(id) }
                    stored = items.detail
                    form = read
                } catch {
                    problem = true
                }
            }
        }
        .tint(WardColor.ink)
    }
}

/// The form the core describes. A stored secret is not read: it stays unless a new one is typed or it is removed.
@available(iOS 17.0, macOS 14.0, *)
private struct WardItemForm: View {
    let form: VaultItemForm
    let stored: VaultItemDetail?
    let folder: String?
    @Bindable var items: WardItems
    let done: () -> Void

    @State private var title: String
    @State private var username: String
    @State private var favorite: Bool
    @State private var sites: [String]
    @State private var fields: [String: String]
    @State private var secrets: [String: String] = [:]
    @State private var removed: Set<String> = []
    /// A note is written in the open; every other secret is hidden until it is asked for.
    @State private var shown: Set<String> = ["note"]
    @State private var weak: [String] = []
    @State private var saving = false
    @State private var problem: String?

    private static let addressParts = ["line1", "line2", "city", "region", "postal_code", "country"]

    init(form: VaultItemForm, stored: VaultItemDetail?, folder: String?, items: WardItems,
         done: @escaping () -> Void) {
        self.form = form
        self.stored = stored
        self.folder = folder
        self.items = items
        self.done = done
        _title = State(initialValue: stored?.title ?? "")
        _username = State(initialValue: stored?.username ?? "")
        _favorite = State(initialValue: stored?.favorite ?? false)
        let origins = stored?.origins ?? []
        _sites = State(initialValue: origins.isEmpty ? [""] : origins)
        _fields = State(initialValue: Dictionary((stored?.fields ?? []).map { ($0.name, $0.value) },
                                                 uniquingKeysWith: { first, _ in first }))
    }

    var body: some View {
        Form {
            Section {
                TextField("Title (required)", text: $title)
                    .accessibilityLabel("Title, required")
                if form.username, form.editable {
                    TextField("Username or email", text: $username)
                        .autocorrectionDisabled()
                        #if os(iOS)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                        #endif
                }
                Toggle("Favourite", isOn: $favorite).tint(WardColor.on)
            }
            .wardCard()
            if form.editable {
                if !form.fields.isEmpty {
                    Section {
                        ForEach(form.fields, id: \.name) { field($0) }
                    } footer: {
                        if !weak.isEmpty {
                            Text("Weak password. " + weak.map(WardItemWords.reason).joined(separator: ". ") + ".")
                                .foregroundStyle(WardColor.bad)
                        }
                    }
                    .wardCard()
                }
                if form.websites { websites }
                if form.addresses { ForEach(addressIDs, id: \.self) { address($0) } }
            }
            if let problem { Section { Text(problem).foregroundStyle(WardColor.bad) }.wardCard() }
        }
        .wardList()
        .navigationTitle(stored == nil ? WardItemWords.template(form.template, kind: form.kind) : "Edit")
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Save", action: save).disabled(saving || !complete)
            }
        }
        .interactiveDismissDisabled(!title.isEmpty || !secrets.isEmpty)
        .task(id: secrets["password"] ?? "") { await rate() }
    }

    private var websites: some View {
        Section {
            ForEach(sites.indices, id: \.self) { at in
                TextField("example.com", text: $sites[at])
                    .autocorrectionDisabled()
                    .accessibilityLabel("Website")
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                    #endif
            }
            Button("Add a website") { sites.append("") }
        } header: {
            Text("Websites")
        } footer: {
            Text("Ward fills this login on these websites only.")
        }
        .wardCard()
    }

    @ViewBuilder
    private func field(_ field: VaultItemForm.Field) -> some View {
        let label = WardItemWords.field(field.name, label: field.label)
        if field.secret {
            secret(field, label: label)
        } else if field.input == "multiline" {
            LabeledContent(label) { TextField(label, text: value(field.name), axis: .vertical).lineLimit(2...8) }
        } else {
            LabeledContent(label) {
                TextField(hint(field), text: value(field.name))
                    .multilineTextAlignment(.trailing)
                    .accessibilityLabel(label)
                    .modifier(WardKeyboard(input: field.input))
            }
        }
    }

    @ViewBuilder
    private func secret(_ field: VaultItemForm.Field, label: String) -> some View {
        let has = stored?.secrets.contains { $0.name == field.name } == true && !removed.contains(field.name)
        let prompt = has ? "Saved. Type a new one to replace it" : hint(field)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(label).font(.footnote).foregroundStyle(WardColor.ink2)
                Spacer()
                if field.generate == "password" {
                    Button("Generate") {
                        if let made = WardProviderController.newPassword(rules: nil) {
                            secrets[field.name] = made
                            shown.insert(field.name)
                        }
                    }
                    .buttonStyle(.borderless)
                }
                if has, !field.required {
                    Button("Remove") {
                        removed.insert(field.name)
                        secrets[field.name] = nil
                    }
                    .buttonStyle(.borderless)
                }
                if secrets[field.name]?.isEmpty == false {
                    Button(shown.contains(field.name) ? "Hide" : "Show") {
                        shown.formSymmetricDifference([field.name])
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel("\(shown.contains(field.name) ? "Hide" : "Show") \(label.lowercased())")
                }
            }
            .font(.footnote.weight(.semibold))
            Group {
                if field.input == "multiline" {
                    let value = secrets[field.name] ?? ""
                    let open = shown.contains(field.name) || value.isEmpty
                    // No system field hides several lines: the letters are there, unseen, and are not read out.
                    TextField(prompt, text: typed(field.name), axis: .vertical)
                        .lineLimit(3...12)
                        .font(field.name == "note" ? .body : .body.monospaced())
                        .foregroundStyle(open ? WardColor.ink : Color.clear)
                        .overlay(alignment: .topLeading) {
                            if !open {
                                let lines = value.split(separator: "\n", omittingEmptySubsequences: false).count
                                Text(lines == 1 ? "1 line, hidden" : "\(lines) lines, hidden")
                                    .foregroundStyle(WardColor.ink2)
                                    .allowsHitTesting(false)
                            }
                        }
                        .accessibilityValue(open ? value : "Hidden")
                } else if shown.contains(field.name) {
                    TextField(prompt, text: typed(field.name)).font(.body.monospaced())
                } else {
                    SecureField(prompt, text: typed(field.name))
                }
            }
            .accessibilityLabel(label)
            .modifier(WardKeyboard(input: field.input, secret: true, sentences: field.name == "note"))
        }
        .padding(.vertical, 4)
    }

    private var addressIDs: [String] {
        let ids = Set(fields.keys.compactMap { name -> String? in
            let parts = name.split(separator: ".")
            return parts.count == 3 && parts[0] == "address" ? String(parts[1]) : nil
        })
        return ids.isEmpty ? ["home"] : ids.sorted()
    }

    private func address(_ id: String) -> some View {
        Section(id == "home" ? "Address" : id.capitalized) {
            ForEach(Self.addressParts, id: \.self) { part in
                TextField(part == "country" ? "Country, two letters (GB)" : WardItemWords.field(part),
                          text: value("address.\(id).\(part)"))
            }
        }
        .wardCard()
    }

    private func value(_ name: String) -> Binding<String> {
        Binding(get: { fields[name] ?? "" }, set: { fields[name] = $0 })
    }

    private func typed(_ name: String) -> Binding<String> {
        Binding(get: { secrets[name] ?? "" }, set: { secrets[name] = $0.isEmpty ? nil : $0 })
    }

    private func hint(_ field: VaultItemForm.Field) -> String {
        switch field.input {
        case "date": return "YYYY-MM-DD"
        case "month": return "YYYY-MM"
        case "card_expiry": return "MM/YY"
        case "country": return "GB"
        case "one_time_seed": return "Setup key from the website"
        default: return field.required ? "Required" : "Optional"
        }
    }

    private var complete: Bool {
        guard !title.trimmingCharacters(in: .whitespaces).isEmpty else { return false }
        return !form.editable || form.fields.allSatisfy { field in
            guard field.required else { return true }
            if !field.secret { return fields[field.name]?.isEmpty == false }
            return secrets[field.name] != nil || stored?.secrets.contains { $0.name == field.name } == true
        }
    }

    private func rate() async {
        guard let password = secrets["password"] else {
            weak = []
            return
        }
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        let rated = try? await items.strength(of: password, about: [title, username].filter { !$0.isEmpty })
        guard !Task.isCancelled else { return }
        weak = rated?.weak == true ? rated?.reasons ?? [] : []
    }

    private func save() {
        problem = nil
        var origins: [String] = []
        for site in sites.map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) }) where !site.isEmpty {
            guard let origin = ServiceOrigin.normalize(site) ?? ServiceOrigin.normalize("https://\(site)") else {
                problem = "“\(site)” is not a website. Type it like example.com."
                return
            }
            if !origins.contains(origin) { origins.append(origin) }
        }
        var secrets = secrets
        for name in removed where secrets[name] == nil { secrets[name] = "" }
        // An address part that was emptied is named, so that it goes.
        let kept = fields.filter { !$0.value.isEmpty || ($0.key.hasPrefix("address.") && stored != nil) }
        let draft = VaultItemDraft(
            id: stored?.id, collection: stored?.folder ?? folder, kind: form.kind,
            template: stored == nil && form.kind == "record" ? form.template : nil,
            title: title.trimmingCharacters(in: .whitespaces),
            username: username.isEmpty ? nil : username, origins: origins, fields: kept, secrets: secrets,
            favorite: favorite
        )
        saving = true
        Task {
            defer { saving = false }
            do {
                _ = try await items.save(draft)
                done()
            } catch ProviderError.failed(let words) {
                problem = "Not saved. \(words.wardSentence)"
            } catch {
                problem = "Not saved. Check dates, numbers and codes, then try again."
            }
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardKeyboard: ViewModifier {
    let input: String
    /// Never corrected and never learned by the keyboard.
    var secret = false
    var sentences = false

    private var words: Bool { !secret && ["text", "multiline"].contains(input) }

    func body(content: Content) -> some View {
        #if os(iOS)
        content
            .autocorrectionDisabled(!words)
            .textInputAutocapitalization(words || sentences ? .sentences : .never)
            .keyboardType(keyboard)
        #else
        content
        #endif
    }

    #if os(iOS)
    private var keyboard: UIKeyboardType {
        switch input {
        case "email": return .emailAddress
        case "url": return .URL
        case "phone": return .phonePad
        case "number", "card_number", "pin": return .numberPad
        case "date", "month", "card_expiry": return .numbersAndPunctuation
        default: return .default
        }
    }
    #endif
}

@available(iOS 17.0, macOS 14.0, *)
private struct WardTrashSheet: View {
    @Bindable var items: WardItems
    let changed: () -> Void
    @State private var list: VaultTrashList?
    @State private var problem: String?
    @State private var askEmpty = false
    @State private var deleting: VaultTrashList.Row?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if let problem { Text(problem).foregroundStyle(WardColor.bad).wardCard() }
                ForEach(list?.rows ?? []) { row in
                    HStack(spacing: 12) {
                        WardTile(title: row.title, symbol: WardItemWords.symbol(row.kind))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(row.title).font(.body.weight(.semibold))
                            Text(row.daysLeft == 1 ? "1 day left" : "\(row.daysLeft) days left")
                                .font(.footnote)
                                .foregroundStyle(WardColor.ink2)
                        }
                        Spacer()
                        Button("Restore") { act("It was not restored. Try again.") { try await items.restore(row.id) } }
                            .buttonStyle(.borderless)
                            .accessibilityLabel("Restore \(row.title)")
                    }
                    .frame(minHeight: 44)
                    .swipeActions { Button("Delete", role: .destructive) { deleting = row } }
                    .accessibilityAction(named: "Delete for good") { deleting = row }
                    .wardCard()
                }
            }
            .wardList()
            .overlay {
                if let list, list.rows.isEmpty {
                    WardNothing(title: "Trash is empty", text: "Items you remove stay here for \(list.retentionDays) days.")
                } else if list == nil, problem == nil {
                    ProgressView()
                }
            }
            .navigationTitle("Trash")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Button("Empty") { askEmpty = true }.disabled(list?.rows.isEmpty != false)
                }
            }
            .confirmationDialog("Delete everything in Trash?", isPresented: $askEmpty, titleVisibility: .visible) {
                Button("Delete for good", role: .destructive) {
                    act("Trash was not emptied. Try again.") {
                        let emptied = try await items.emptyTrash()
                        if emptied.kept > 0 {
                            problem = "\(emptied.kept) stayed: two devices changed them at the same time."
                        }
                    }
                }
            } message: {
                Text("This cannot be undone, on any of your devices.")
            }
            .confirmationDialog("Delete \(deleting?.title ?? "") for good?", isPresented: Binding(
                get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
                Button("Delete for good", role: .destructive) {
                    guard let id = deleting?.id else { return }
                    act("It was not deleted. Try again.") { try await items.delete(id) }
                }
            } message: {
                Text("This cannot be undone, on any of your devices.")
            }
            .task { await read() }
        }
        .tint(WardColor.ink)
    }

    private func read() async {
        do { list = try await items.trashList() } catch { problem = "Trash could not be read. Close it and try again." }
    }

    private func act(_ failed: String, _ work: @escaping () async throws -> Void) {
        problem = nil
        Task {
            do {
                try await work()
                changed()
            } catch {
                problem = failed
            }
            await read()
        }
    }
}

/// Weak, reused and old passwords. All of it is worked out on this iPhone.
@available(iOS 17.0, macOS 14.0, *)
private struct WardCheckUpSheet: View {
    @Bindable var items: WardItems
    let session: VaultSessionLockController
    let changed: () -> Void
    @State private var found: VaultCheckUp?
    @State private var names: [String: VaultItemsPage.Row] = [:]
    @State private var problem = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if let found, !found.items.isEmpty {
                    Section {
                        LabeledContent("Weak", value: "\(found.weak)")
                        LabeledContent("Used more than once", value: "\(found.reused)")
                        LabeledContent("Over a year old", value: "\(found.old)")
                    } footer: {
                        Text("Checked on this iPhone. Nothing is sent anywhere.")
                    }
                    .wardCard()
                    Section("Change these") {
                        ForEach(found.items) { item in
                            NavigationLink {
                                WardItemView(id: item.id, title: names[item.id]?.title ?? "Item",
                                             kind: names[item.id]?.kind ?? "login", items: items, session: session,
                                             changed: {
                                                 changed()
                                                 Task { await check() }
                                             })
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(names[item.id]?.title ?? "Item").font(.body.weight(.semibold))
                                    Text(why(item)).font(.footnote).foregroundStyle(WardColor.ink2)
                                }
                                .frame(minHeight: 44)
                            }
                        }
                    }
                    .wardCard()
                }
            }
            .wardList()
            .overlay {
                if problem {
                    WardNothing(title: "The check did not finish", text: "Your vault is unchanged.",
                                action: "Try again") { Task { await check() } }
                } else if let found, found.items.isEmpty {
                    WardNothing(title: "Nothing to change", text: "No weak, reused or old password was found.")
                } else if found == nil {
                    ProgressView()
                }
            }
            .navigationTitle("Check passwords")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
            .task { if found == nil { await check() } }
        }
        .tint(WardColor.ink)
    }

    private func check() async {
        problem = false
        do {
            let result = try await items.checkUp()
            var rows: [String: VaultItemsPage.Row] = [:]
            repeat {
                try await items.browse(offset: rows.count)
                guard let page = items.page, !page.rows.isEmpty else { break }
                for row in page.rows { rows[row.id] = row }
            } while (items.page?.more ?? 0) > 0
            names = rows
            found = result
        } catch {
            problem = true
        }
    }

    private func why(_ item: VaultCheckUp.Item) -> String {
        var parts = (item.reasons ?? []).map(WardItemWords.reason)
        if item.weak, parts.isEmpty { parts.append("Weak") }
        if item.reusedGroup != nil { parts.append("Used on another item too") }
        if parts.isEmpty { parts.append("Over a year old") }
        return parts.joined(separator: ". ")
    }
}

/// Another password manager's file: read, shown as numbers, then saved.
@available(iOS 17.0, macOS 14.0, *)
private struct WardImportSheet: View {
    @Bindable var items: WardItems
    let changed: () -> Void
    @State private var source = WardItemWords.imports[0].id
    @State private var picking = false
    @State private var file: Data?
    @State private var preview: VaultImportPreview?
    @State private var result: VaultImportResult?
    @State private var problem: String?
    @State private var busy = false
    @Environment(\.dismiss) private var dismiss

    private static let largest = 32 * 1024 * 1024

    var body: some View {
        NavigationStack {
            List {
                if let result { outcome(result) } else { start }
                if let problem { Text(problem).foregroundStyle(WardColor.bad).wardCard() }
            }
            .wardList()
            .overlay { if busy { ProgressView() } }
            .disabled(busy)
            .navigationTitle("Import")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.data]) { read($0) }
            .onChange(of: source) {
                file = nil
                preview = nil
                problem = nil
            }
            .onDisappear { file = nil }
        }
        .tint(WardColor.ink)
    }

    @ViewBuilder
    private var start: some View {
        Section {
            Picker("From", selection: $source) {
                ForEach(WardItemWords.imports, id: \.id) { Text($0.name).tag($0.id) }
            }
            Button(file == nil ? "Choose the file" : "Choose another file") { picking = true }
        } footer: {
            Text("Export your passwords from the other app first. Nothing is saved until you see what is in the file.")
        }
        .wardCard()
        if let preview {
            Section {
                ForEach(preview.counts, id: \.kind) { LabeledContent(WardItemWords.tab($0.kind), value: "\($0.count)") }
                if preview.alreadyPresent > 0 {
                    LabeledContent("Already in Ward, left as they are", value: "\(preview.alreadyPresent)")
                }
                if preview.otherContent > 0 {
                    LabeledContent("In Ward with other content", value: "\(preview.otherContent)")
                }
                if preview.unreadable + preview.failed > 0 {
                    LabeledContent("Could not be read", value: "\(preview.unreadable + preview.failed)")
                }
                leftOut(preview.notes)
                Button("Import") { save() }.buttonStyle(WardButtonStyle()).listRowSeparator(.hidden)
            } header: {
                Text("In this file")
            }
            .wardCard()
        }
    }

    @ViewBuilder
    private func outcome(_ result: VaultImportResult) -> some View {
        Section {
            LabeledContent("Imported", value: "\(result.saved)")
            if result.skipped > 0 { LabeledContent("Already in Ward", value: "\(result.skipped)") }
            if result.rejected > 0 { LabeledContent("Could not be read", value: "\(result.rejected)") }
            leftOut(result.notes)
        } footer: {
            Text("Delete the exported file now: anyone who opens it can read your passwords.")
        }
        .wardCard()
        if !result.failed.isEmpty {
            Section("Not imported") {
                ForEach(result.failed, id: \.row) { failed in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(failed.row).font(.body.weight(.semibold))
                        Text(failed.reason).font(.footnote).foregroundStyle(WardColor.ink2)
                    }
                }
            }
            .wardCard()
        }
        Button("Done") { dismiss() }.buttonStyle(WardButtonStyle()).listRowBackground(Color.clear)
    }

    /// What the importer says it did not take over, in its own words.
    @ViewBuilder
    private func leftOut(_ notes: [String]?) -> some View {
        if let notes, !notes.isEmpty {
            DisclosureGroup("Left out (\(notes.count))") {
                ForEach(notes, id: \.self) { Text($0.wardSentence).font(.footnote).foregroundStyle(WardColor.ink2) }
            }
        }
    }

    private func read(_ picked: Result<URL, Error>) {
        problem = nil
        preview = nil
        guard case .success(let url) = picked else { return }
        let opened = url.startAccessingSecurityScopedResource()
        defer { if opened { url.stopAccessingSecurityScopedResource() } }
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        guard size <= Self.largest else {
            problem = "That file is larger than 32 MB. Choose the export file itself."
            return
        }
        guard let data = try? Data(contentsOf: url) else {
            problem = "That file could not be opened. Choose it again."
            return
        }
        file = data
        work("That file is not the export of the app chosen above. Choose the other app or another file.") {
            preview = try await items.importPreview(source: source, content: data)
        }
    }

    private func save() {
        guard let file else { return }
        work("The import did not finish. Try again: what is in Ward already is not added twice.") {
            result = try await items.importFile(source: source, content: file)
            self.file = nil
            changed()
        }
    }

    private func work(_ failed: String, _ job: @escaping () async throws -> Void) {
        busy = true
        Task {
            defer { busy = false }
            do { try await job() } catch { problem = failed }
        }
    }
}
#endif
