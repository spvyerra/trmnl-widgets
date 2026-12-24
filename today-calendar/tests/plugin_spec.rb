# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'Today: Calendar' do
  # One instant per example: the frozen clock and the sample events share it,
  # so the suite stays correct whenever it runs.
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }

  MOCK_URL = 'https://calendar.example.com/basic.ics'
  MOCK_URL_2 = 'https://calendar.example.com/holidays.ics'

  # Sample events in the shape the server's iCal parser produces,
  # dated relative to the example's reference time so nothing goes stale.
  def build_items(reference)
    zone = ActiveSupport::TimeZone['America/Los_Angeles']
    day = reference.in_time_zone(zone).to_date

    # Mirrors the shape LaraPaper's iCal parser emits: iCal property names,
    # no all_day flag (all-day events arrive as midnight-to-midnight).
    base = lambda do |start, finish, summary|
      {
        'SUMMARY' => summary, 'STATUS' => 'CONFIRMED',
        'DTSTART' => start.iso8601, 'DTEND' => finish.iso8601,
        'DTSTAMP' => reference.iso8601, 'UID' => "#{summary}-uid@example.com",
        'SEQUENCE' => '0', 'TRANSP' => 'OPAQUE', 'CREATED' => reference.iso8601,
        'LAST-MODIFIED' => reference.iso8601
      }
    end
    timed = lambda do |offset, hour, minute, duration, summary|
      start = zone.local(day.year, day.month, day.day, hour, minute) + offset.days
      finish = start + duration.minutes
      item = base.call(start, finish, summary)
      item['LOCATION'] = '1 Main St' if offset == 1
      item['DESCRIPTION'] = "Details for #{summary}" if offset == 2
      item
    end
    all_day = lambda do |offset, summary|
      base.call(zone.local(day.year, day.month, day.day) + offset.days,
                zone.local(day.year, day.month, day.day) + (offset + 1).days, summary)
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
      # Newer parsers do emit the flag; keep one to cover that path.
      all_day.call(15, 'Passport expires soon').merge('all_day' => true),
      { 'SUMMARY' => 'Cancelled meeting', 'STATUS' => 'CANCELLED',
        'DTSTART' => (reference + 1.day).iso8601,
        'DTEND' => (reference + 1.day + 3600).iso8601 }
    ]
  end

  let(:custom_fields) { { 'ical_url' => MOCK_URL } }

  let(:mocks) do
    { MOCK_URL => { json: { 'ical' => build_items(reference) } } }
  end

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows today\'s events and the days ahead' do
    screen = trmnl.render(mocks:, custom_fields:, now:)

    expect(screen).to have_text('Team standup')
    expect(screen).to have_text('Dentist appointment')
    expect(screen).to have_no_problems
  end

  it 'shows the empty state when the calendar has no events' do
    screen = trmnl.render(mocks: { MOCK_URL => { json: { 'ical' => [] } } }, custom_fields:, now:)

    expect(screen).to have_text('No events')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end

  it 'merges events from multiple polling URLs' do
    second = { 'SUMMARY' => 'Holiday feed event', 'STATUS' => 'CONFIRMED',
               'DTSTART' => (reference + 1.day).iso8601,
               'DTEND' => (reference + 1.day + 3600).iso8601 }
    fields = { 'ical_url' => "#{MOCK_URL}\n#{MOCK_URL_2}",
               'calendar_names' => 'Work calendar, Family calendar' }
    screen = trmnl.render(mocks: {
      MOCK_URL => { json: { 'ical' => build_items(reference) } },
      MOCK_URL_2 => { json: { 'ical' => [second] } }
    }, custom_fields: fields, now:)

    expect(screen).to have_text('Team standup')
    expect(screen).to have_text('Holiday feed event')
    expect(screen).to have_text('Work calendar')
    expect(screen).to have_text('Family calendar')
    expect(screen).to have_no_problems
  end

  it 'labels events by feed order only when multiple feeds are configured' do
    single = trmnl.transform(mocks:, custom_fields:, now:)
    expect(single.error).to be_nil
    expect(single.data['events'].map { |event| event['calendar'] }.compact).to be_empty

    second = { 'SUMMARY' => 'Holiday feed event', 'STATUS' => 'CONFIRMED',
               'DTSTART' => (reference + 1.day).iso8601,
               'DTEND' => (reference + 1.day + 3600).iso8601 }
    fields = { 'ical_url' => "#{MOCK_URL},#{MOCK_URL_2}" }
    multi_mocks = {
      MOCK_URL => { json: { 'ical' => build_items(reference) } },
      MOCK_URL_2 => { json: { 'ical' => [second] } }
    }
    multi = trmnl.transform(mocks: multi_mocks, custom_fields: fields, now:)

    expect(multi.error).to be_nil
    expect(multi.data['events'].map { |event| event['calendar'] }.uniq)
      .to match_array(['Calendar 1', 'Calendar 2'])
    holiday = multi.data['events'].find { |event| event['summary'] == 'Holiday feed event' }
    expect(holiday['calendar']).to eq('Calendar 2')

    named = trmnl.transform(mocks: multi_mocks,
                            custom_fields: fields.merge('calendar_names' => 'Work, Family'), now:)

    expect(named.error).to be_nil
    expect(named.data['events'].map { |event| event['calendar'] }.uniq)
      .to match_array(['Work', 'Family'])
    named_holiday = named.data['events'].find { |event| event['summary'] == 'Holiday feed event' }
    expect(named_holiday['calendar']).to eq('Family')
  end
end
