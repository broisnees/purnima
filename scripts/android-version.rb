# A pushed tag is authoritative. Manual releases increment the latest stable patch.
pattern = /\Av(\d+)\.(\d+)\.(\d+)\z/
if ENV['GITHUB_REF_TYPE'] == 'tag'
  tag = ENV.fetch('GITHUB_REF_NAME')
  abort 'Expected vMAJOR.MINOR.PATCH' unless pattern.match?(tag)
  name = tag.delete_prefix('v')
else
  tags = IO.popen(%w[git tag --list v*], &:readlines)
  abort 'Unable to list tags' unless $?.success?
  parts = tags.filter_map { |tag| pattern.match(tag.chomp)&.captures&.map(&:to_i) }.max || [1, 0, 0]
  parts[2] += 1
  name = parts.join('.')
end
puts "VERSION_NAME=#{name}"
puts "VERSION_CODE=#{Integer(ENV.fetch('GITHUB_RUN_NUMBER')) + 1}"
