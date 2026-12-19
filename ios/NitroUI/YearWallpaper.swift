import AppIntents
import UIKit
import UniformTypeIdentifiers

enum YearStyle: String, AppEnum {
    case selected, charcoal, paper, midnight, orbit, bloom, tide
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Year style"
    static let caseDisplayRepresentations: [YearStyle: DisplayRepresentation] = [
        .selected: "Selected in Purnima", .charcoal: "Charcoal", .paper: "Paper", .midnight: "Midnight", .orbit: "Orbit", .bloom: "Bloom", .tide: "Tide"
    ]

}

struct YearWallpaper: AppIntent {
    static let title: LocalizedStringResource = "Create Purnima Year Wallpaper"
    @Parameter(title: "Style", default: .selected) var style: YearStyle

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<IntentFile> {
        let design = WallpaperDesign(rawValue: style.rawValue) ?? .selected
        guard let data = design.image().pngData() else { throw CocoaError(.fileWriteUnknown) }
        return .result(value: IntentFile(data: data, filename: "Purnima.png", type: .png))
    }
}
