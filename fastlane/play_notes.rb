require 'fileutils'
require 'open3'

module PlayNotes
  ROOT = File.expand_path('..', __dir__)
  # Only publish known feature names. Raw commit subjects can contain developer details.
  FEATURES = {
    /calendar|month|timeline|occasion|festival|holiday/i => 'calendar and holidays',
    /moon|lunar|panchang|tithi/i => 'Panchang and moon phases',
    /reminder|alarm/i => 'reminders',
    /routine|journal/i => 'routines and journal',
    /note/i => 'notes',
    /weather|location/i => 'local weather',
    /sync/i => 'calendar sync',
    /widget/i => 'widgets',
    /wallpaper/i => 'wallpapers',
    /settings/i => 'settings',
    /i18n/i => 'translations'
  }.freeze

  def self.git(*args)
    output, status = Open3.capture2('git', *args, chdir: ROOT)
    raise 'Unable to read release history' unless status.success?
    output.strip
  end

  def self.render(code, files)
    return File.read(File.join(__dir__, 'first-release-en-GB.txt')).strip if code == 1

    areas = FEATURES.filter_map do |pattern, label|
      label if files.any? { |path| File.basename(path).match?(pattern) }
    end
    return "Purnima build #{code} includes maintenance updates." if areas.empty?

    "Updated in Purnima build #{code}\n\n" + areas.map { |area| "• #{area}" }.join("\n")
  end

  def self.write(code, directory)
    base = git('tag', '--merged', 'HEAD', '--list', 'play-build-*', '--sort=-version:refname')
           .lines.map(&:strip).find { |tag| tag.match?(/\Aplay-build-\d+\z/) } || 'v1.0.0'
    files = git('diff', '--name-only', base, 'HEAD', '--', 'src', 'Modules', 'android/app/src/main').lines
    notes = render(code, files)
    raise 'Invalid Play release notes' unless (1..500).cover?(notes.length)

    path = File.join(directory, 'en-GB', 'changelogs')
    FileUtils.mkdir_p(path)
    File.write(File.join(path, "#{code}.txt"), notes)
    notes
  end
end
