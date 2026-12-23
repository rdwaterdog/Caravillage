// "On my way" and "I'm here" by voice, through Siri on the iPhone or in CarPlay.
// Added to the app target by plugins/withRideVoice.js, because Siri only finds
// App Shortcuts that are compiled into the app itself.
//
// These run without opening the app, so they work while the phone is locked. The app
// saves a "voice key" when a driver signs in (src/lib/voice.ts). The notify function
// uses that key to work out who is driving, which ride they mean, and who to tell.
import AppIntents
import Foundation

private enum RideUpdate: String {
  case onTheWay = "on_the_way"
  case arrived = "arrived"
}

private struct RideChoice: Decodable {
  let id: String
  let label: String
}

private struct RideReply: Decodable {
  let say: String
  var choices: [RideChoice]? = nil
}

private enum RideVoice {
  static func send(_ update: RideUpdate, pick: String? = nil) async -> RideReply {
    let saved = UserDefaults.standard
    guard
      let key = saved.string(forKey: "caravillage.voice.key"), !key.isEmpty,
      let address = saved.string(forKey: "caravillage.voice.url"),
      let url = URL(string: address)
    else {
      return RideReply(say: "Open Caravillage on your iPhone and sign in first. Then I can send ride updates.")
    }

    // Ride times are plain local times, so the server needs this phone's local time.
    let clock = DateFormatter()
    clock.locale = Locale(identifier: "en_US_POSIX")
    clock.dateFormat = "yyyy-MM-dd'T'HH:mm"

    var body = ["type": "voice", "key": key, "kind": update.rawValue, "now": clock.string(from: Date())]
    if let pick = pick { body["pick"] = pick }

    var request = URLRequest(url: url, timeoutInterval: 15)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    if let apiKey = saved.string(forKey: "caravillage.voice.apikey") {
      request.setValue(apiKey, forHTTPHeaderField: "apikey")
    }

    do {
      request.httpBody = try JSONEncoder().encode(body)
      let (data, _) = try await URLSession.shared.data(for: request)
      return try JSONDecoder().decode(RideReply.self, from: data)
    } catch {
      return RideReply(say: "I couldn't confirm that went through. Check Caravillage when you're parked.")
    }
  }
}

struct OnMyWayIntent: AppIntent {
  static var title: LocalizedStringResource = "On my way"
  static var description = IntentDescription("Tells the families on your next ride that you're on the way.")
  static var openAppWhenRun = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  @Parameter(title: "Ride")
  var ride: String?

  func perform() async throws -> some IntentResult & ProvidesDialog {
    var reply = await RideVoice.send(.onTheWay)
    if let choices = reply.choices, !choices.isEmpty {
      let label = try await $ride.requestDisambiguation(among: choices.map { $0.label }, dialog: "Which ride?")
      reply = await RideVoice.send(.onTheWay, pick: choices.first { $0.label == label }?.id)
    }
    return .result(dialog: IntentDialog(stringLiteral: reply.say))
  }
}

struct ImHereIntent: AppIntent {
  static var title: LocalizedStringResource = "I'm here"
  static var description = IntentDescription("Tells the families on your ride that you've arrived.")
  static var openAppWhenRun = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  @Parameter(title: "Ride")
  var ride: String?

  func perform() async throws -> some IntentResult & ProvidesDialog {
    var reply = await RideVoice.send(.arrived)
    if let choices = reply.choices, !choices.isEmpty {
      let label = try await $ride.requestDisambiguation(among: choices.map { $0.label }, dialog: "Which ride?")
      reply = await RideVoice.send(.arrived, pick: choices.first { $0.label == label }?.id)
    }
    return .result(dialog: IntentDialog(stringLiteral: reply.say))
  }
}

// Apple requires the app's name in every phrase.
struct RideShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: OnMyWayIntent(),
      phrases: [
        "\(.applicationName) on my way",
        "\(.applicationName) I'm on my way",
        "Tell \(.applicationName) I'm on my way",
        "On my way with \(.applicationName)",
      ],
      shortTitle: "On my way",
      systemImageName: "car.fill"
    )
    AppShortcut(
      intent: ImHereIntent(),
      phrases: [
        "\(.applicationName) I'm here",
        "\(.applicationName) I am here",
        "Tell \(.applicationName) I'm here",
        "I'm here with \(.applicationName)",
      ],
      shortTitle: "I'm here",
      systemImageName: "flag.fill"
    )
  }
}
