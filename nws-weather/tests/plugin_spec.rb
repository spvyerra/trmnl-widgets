# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'NWS Weather' do
  # One instant per example: the frozen clock and the sample forecast share it,
  # so the suite stays correct whenever it runs.
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }
  let(:zone) { ActiveSupport::TimeZone['America/Los_Angeles'] }

  POINTS_URL = 'https://api.weather.gov/points/37.7749,-122.4194'
  FORECAST_URL = 'https://api.weather.gov/gridpoints/TEST/1,2/forecast'
  HOURLY_URL = 'https://api.weather.gov/gridpoints/TEST/1,2/forecast/hourly'
  STATIONS_URL = 'https://api.weather.gov/gridpoints/TEST/1,2/stations'
  OBS_URL = 'https://api.weather.gov/stations/TEST1/observations/latest'

  # Sample NWS payloads in the shapes api.weather.gov returns, dated relative to
  # the example's reference time so tomorrow's periods never go stale.
  def build_weather(reference)
    local = reference.in_time_zone(zone)
    today = local.to_date
    tmrw = today + 1
    hour_start = zone.local(local.year, local.month, local.day, local.hour)

    conditions = %w[Sunny Partly Cloudy Mostly Sunny Chance Showers Rain Showers]
    hourly_periods = (0..12).map do |i|
      start = hour_start + i.hours
      {
        'startTime' => start.iso8601, 'endTime' => (start + 1.hour).iso8601,
        'temperature' => 55 + (i % 6), 'temperatureUnit' => 'F',
        'shortForecast' => conditions[i % conditions.size],
        'isDaytime' => start.hour >= 7 && start.hour < 19,
        'probabilityOfPrecipitation' => { 'unitCode' => 'wmoUnit:percent', 'value' => i.even? ? 0 : 20 }
      }
    end

    daily_periods = [
      { 'name' => 'Today', 'startTime' => zone.local(today.year, today.month, today.day, 6).iso8601,
        'temperature' => 58, 'temperatureUnit' => 'F', 'shortForecast' => 'Sunny', 'isDaytime' => true },
      { 'name' => 'Tonight', 'startTime' => zone.local(today.year, today.month, today.day, 18).iso8601,
        'temperature' => 46, 'temperatureUnit' => 'F', 'shortForecast' => 'Mostly Clear', 'isDaytime' => false },
      { 'name' => tmrw.strftime('%A'), 'startTime' => zone.local(tmrw.year, tmrw.month, tmrw.day, 6).iso8601,
        'temperature' => 61, 'temperatureUnit' => 'F', 'shortForecast' => 'Sunny', 'isDaytime' => true },
      { 'name' => "#{tmrw.strftime('%A')} Night", 'startTime' => zone.local(tmrw.year, tmrw.month, tmrw.day, 18).iso8601,
        'temperature' => 48, 'temperatureUnit' => 'F', 'shortForecast' => 'Mostly Clear', 'isDaytime' => false }
    ]

    points = {
      'properties' => {
        'forecast' => FORECAST_URL, 'forecastHourly' => HOURLY_URL,
        'observationStations' => STATIONS_URL, 'timeZone' => 'America/Los_Angeles',
        'relativeLocation' => { 'properties' => { 'city' => 'Testville', 'state' => 'TS' } }
      }
    }
    daily = { 'properties' => { 'periods' => daily_periods } }
    hourly = { 'properties' => { 'periods' => hourly_periods } }
    stations = { 'features' => [{ 'properties' => { 'stationIdentifier' => 'TEST1' } }] }
    # 15 C -> 59 F, 10 km/h -> 6 mph.
    obs = { 'properties' => {
      'timestamp' => reference.iso8601, 'textDescription' => 'Sunny',
      'temperature' => { 'unitCode' => 'wmoUnit:degC', 'value' => 15.0 },
      'windSpeed' => { 'unitCode' => 'wmoUnit:km_h-1', 'value' => 10.0 },
      'relativeHumidity' => { 'unitCode' => 'wmoUnit:percent', 'value' => 55.0 }
    } }

    { POINTS_URL => { json: points }, FORECAST_URL => { json: daily },
      HOURLY_URL => { json: hourly }, STATIONS_URL => { json: stations }, OBS_URL => { json: obs } }
  end

  let(:custom_fields) { { 'lat_lon' => '37.7749,-122.4194' } }
  let(:mocks) { build_weather(reference) }

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows current conditions, the next 12 hours and tomorrow' do
    screen = trmnl.render(mocks:, custom_fields:, now:)

    expect(screen).to have_text('Testville, TS')
    expect(screen).to have_text('59°')
    expect(screen).to have_text('Sunny')
    expect(screen).to have_text('Tomorrow')
    expect(screen).to have_text('61°')
    expect(screen).to have_text('48°')
    expect(screen).to have_no_problems
  end

  it 'falls back to the hourly forecast when no observation has a temperature' do
    mocks = build_weather(reference)
    mocks[OBS_URL] = { json: { 'properties' => { 'temperature' => { 'value' => nil } } } }
    screen = trmnl.render(mocks:, custom_fields:, now:)

    expect(screen).to have_text('Testville, TS')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end

  it 'shows the empty state when the point cannot be resolved' do
    screen = trmnl.render(mocks: { POINTS_URL => { json: {} } }, custom_fields:, now:)

    expect(screen).to have_text('Weather unavailable')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end

  it 'shapes the transform output' do
    result = trmnl.transform(mocks:, custom_fields:, now:)

    expect(result.error).to be_nil
    expect(result.data['location']).to eq('Testville, TS')
    expect(result.data['current']['temp_f']).to eq(59)
    expect(result.data['current']['wind_mph']).to eq(6)
    expect(result.data['current']['humidity']).to eq(55)
    expect(result.data['hourly'].size).to eq(12)
    expect(result.data['tomorrow']['high_f']).to eq(61)
    expect(result.data['tomorrow']['low_f']).to eq(48)
  end

  it 'maps conditions to icon keys and flags the current hour' do
    result = trmnl.transform(mocks:, custom_fields:, now:)

    expect(result.data['current']['icon']).to eq('sun')
    expect(result.data['tomorrow']['icon']).to eq('sun')
    expect(result.data['hourly'].map { |h| h['icon'] }).to include('rain')
    expect(result.data['hourly'].count { |h| h['now'] }).to eq(1)
  end
end
