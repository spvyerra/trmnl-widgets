# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'Today: Calendar' do
  # One instant per example: the frozen clock and the sample events share it,
  # so the suite stays correct whenever it runs.
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }

  MOCK_URL = 'https://www.googleapis.com/calendar/v3/calendars/*/events*'

  # Sample events in the shape the Google Calendar API returns,
  # dated relative to the example's reference time so nothing goes stale.
  def build_items(reference)
    zone = ActiveSupport::TimeZone['America/Los_Angeles']
    day = reference.in_time_zone(zone).to_date

    timed = lambda do |offset, hour, minute, duration, summary|
      start = zone.local(day.year, day.month, day.day, hour, minute) + offset.days
      finish = start + duration.minutes
      {
        'summary' => summary, 'status' => 'confirmed',
        'start' => { 'dateTime' => start.iso8601 },
        'end' => { 'dateTime' => finish.iso8601 }
      }
    end
    all_day = lambda do |offset, summary|
      {
        'summary' => summary, 'status' => 'confirmed',
        'start' => { 'date' => (day + offset.days).iso8601 },
        'end' => { 'date' => (day + (offset + 1).days).iso8601 }
      }
    end

    [
      timed.call(0, 9, 0, 60, 'Team standup'),
      timed.call(0, 12, 30, 45, 'Lunch with Sam'),
      timed.call(0, 18, 0, 120, 'Gym'),
      timed.call(1, 10, 0, 30, 'Dentist appointment'),
      timed.call(1, 14, 0, 60, 'Design review'),
      timed.call(2, 9, 30, 30, '1:1 with manager'),
      all_day.call(3, "Alice's birthday"),
      timed.call(3, 11, 0, 90, 'Workshop: e-ink displays'),
      timed.call(4, 13, 0, 60, 'Flight to NYC'),
      all_day.call(5, 'Company holiday'),
      timed.call(5, 16, 0, 120, 'Dinner with parents'),
      timed.call(6, 10, 0, 45, 'Quarterly planning'),
      timed.call(7, 15, 30, 30, 'Coffee with Alex'),
      timed.call(12, 10, 0, 30, 'Weekly retro'),
      all_day.call(15, 'Passport expires soon'),
      { 'summary' => 'Cancelled meeting', 'status' => 'cancelled',
        'start' => { 'dateTime' => (reference + 1.day).iso8601 },
        'end' => { 'dateTime' => (reference + 1.day + 3600).iso8601 } }
    ].sort_by { |i| i.dig('start', 'dateTime') || i.dig('start', 'date').to_s }
  end

  let(:mocks) do
    { MOCK_URL => { json: { 'kind' => 'calendar#events', 'summary' => 'Primary', 'items' => build_items(reference) } } }
  end

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows today\'s events and the days ahead' do
    screen = trmnl.render(mocks:, now:)

    expect(screen).to have_text('Team standup')
    expect(screen).to have_text('Dentist appointment')
    expect(screen).to have_no_problems
  end

  it 'shows the empty state when the calendar has no events' do
    screen = trmnl.render(mocks: { MOCK_URL => { json: { 'items' => [] } } }, now:)

    expect(screen).to have_text('No events')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end
end
