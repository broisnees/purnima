import SwiftUI
import WidgetKit

private let calendar = Calendar(identifier: .gregorian)
private let months = ["Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Asoj",
                      "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"]

private let nepaliMonths = ["बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत"]
private let nepaliWeek = ["आइतबार", "सोमबार", "मंगलबार", "बुधबार", "बिहिबार", "शुक्रबार", "शनिबार"]

private func digits(_ value: Int) -> String {
    String(String(value).compactMap { $0.wholeNumberValue.map { Array("०१२३४५६७८९")[$0] } })
}

enum DateMode { case both, english, nepali }

private func nepaliDate(_ date: Date) -> (month: Int, day: Int, year: Int)? {
    guard let url = Bundle.main.url(forResource: "months", withExtension: "txt"),
          let data = try? String(contentsOf: url, encoding: .utf8) else { return nil }
    let lines = data.split(separator: "\n")
    guard lines.count == 2, let epoch = Int(lines[0]) else { return nil }
    let local = date.timeIntervalSince1970 + Double(calendar.timeZone.secondsFromGMT(for: date))
    var day = Int(floor(local / 86400)) - epoch
    guard day >= 0 else { return nil }
    for (index, digit) in lines[1].enumerated() {
        let length = 29 + (digit.wholeNumberValue ?? 0)
        if day < length { return (index % 12, day + 1, 1970 + index / 12) }
        day -= length
    }
    return nil
}

struct Day: TimelineEntry {
    let date: Date
    let detail: String
    let nepali: Bool
    let weekday: String
    let number: String
    let month: String

    init(_ date: Date, mode: DateMode) {
        self.date = date
        let bs = nepaliDate(date)
        nepali = mode == .nepali
        if nepali {
            weekday = nepaliWeek[calendar.component(.weekday, from: date) - 1]
            number = bs.map { digits($0.day) } ?? "–"
            month = bs.map { nepaliMonths[$0.month] } ?? "मिति उपलब्ध छैन"
            detail = bs.map { digits($0.year) } ?? ""
            return
        }
        if mode == .both, let bs {
            detail = "\(months[bs.month]) \(bs.day), \(bs.year)"
        } else {
            detail = String(calendar.component(.year, from: date))
        }
        let english = Locale(identifier: "en_US")
        weekday = date.formatted(.dateTime.locale(english).weekday(.wide))
        number = String(calendar.component(.day, from: date))
        month = date.formatted(.dateTime.locale(english).month(.wide))
    }
}

struct Days: TimelineProvider {
    let mode: DateMode
    func placeholder(in context: Context) -> Day { Day(.now, mode: mode) }
    func getSnapshot(in context: Context, completion: @escaping (Day) -> Void) { completion(Day(.now, mode: mode)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Day>) -> Void) {
        let start = calendar.startOfDay(for: .now)
        let days = (0..<8).map { Day(calendar.date(byAdding: .day, value: $0, to: start)!, mode: mode) }
        completion(Timeline(entries: days, policy: .atEnd))
    }
}

struct DateView: View {
    @Environment(\.widgetFamily) private var family
    let day: Day

    private var weekday: some View {
        Text(day.weekday.uppercased())
            .font(.system(size: 12, weight: .semibold))
            .tracking(day.nepali ? 0 : 1.4)
            .foregroundStyle(.white.opacity(0.72))
    }

    private var number: some View {
        Text(day.number)
            .font(.system(size: 100, weight: .medium, design: .rounded))
            .tracking(day.nepali ? 0 : -4)
            .minimumScaleFactor(0.4)
    }

    @ViewBuilder private var dates: some View {
        Text(day.month).font(.system(size: family == .systemMedium ? 24 : 17, weight: .semibold))
        if !day.detail.isEmpty {
            Text(day.detail).font(.system(size: family == .systemMedium ? 16 : 13, weight: .medium))
                .foregroundStyle(.white.opacity(0.72))
        }
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryCircular:
            VStack(spacing: 0) {
                Text(day.weekday.prefix(day.nepali ? 2 : 3).uppercased()).font(.caption2.bold())
                Text(day.number).font(.system(size: 24, weight: .semibold, design: .rounded))
            }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text("\(day.weekday.prefix(day.nepali ? 2 : 3)), \(day.month) \(day.number)").font(.headline)
                Text(day.detail).font(.subheadline)
            }
        default:
            Group {
                if family == .systemMedium {
                    HStack(spacing: 18) {
                        number.frame(maxWidth: .infinity)
                        VStack(alignment: .leading, spacing: 5) {
                            weekday
                            dates
                        }.layoutPriority(1)
                    }.padding(.horizontal, 6)
                } else {
                    VStack(spacing: 1) {
                        weekday.fixedSize(horizontal: false, vertical: true)
                        number.frame(maxHeight: .infinity)
                        VStack(spacing: 2) { dates }.fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .foregroundStyle(.white)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel([day.weekday, day.month + " " + day.number, day.detail]
                .compactMap { $0 }.joined(separator: ", "))
        }
    }

    var body: some View {
        let background = Color(white: 0.065)
        Group {
            if #available(iOS 17, *) {
                content.containerBackground(for: .widget) { background }
            } else if family == .systemSmall || family == .systemMedium {
                content.padding(14).frame(maxWidth: .infinity, maxHeight: .infinity).background(background)
            } else { content }
        }.lineLimit(1).minimumScaleFactor(0.75)
    }
}

private func configuration(_ kind: String, _ mode: DateMode, _ title: String, _ summary: String) -> some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Days(mode: mode)) { DateView(day: $0) }
        .configurationDisplayName(title)
        .description(summary)
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
}

struct NepaliWidget: Widget {
    var body: some WidgetConfiguration {
        configuration("PurnimaNepali", .nepali, "नेपाली · Nepali", "विक्रम संवत् अनुसार आजको मिति।")
    }
}

struct EnglishWidget: Widget {
    var body: some WidgetConfiguration {
        configuration("PurnimaEnglish", .english, "English", "Today in the Gregorian calendar.")
    }
}

struct PurnimaWidget: Widget {
    var body: some WidgetConfiguration {
        configuration("PurnimaYear", .both, "Purnima · Today", "Today in the Gregorian and Bikram Sambat calendars.")
    }
}

@main
struct PurnimaWidgets: WidgetBundle {
    var body: some Widget {
        NepaliWidget()
        EnglishWidget()
        PurnimaWidget()
    }
}
