# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'NBA Today' do
  let(:reference) { Time.utc(2026, 12, 19, 20, 0, 0) }
  let(:now) { reference.iso8601 }
  let(:zone) { ActiveSupport::TimeZone['America/Los_Angeles'] }
  let(:custom_fields) { {} }

  STANDINGS_URL = 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings'
  SCOREBOARD_URL = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='

  TEAM_INFO = {
    'ATL' => { 'id' => '1', 'name' => 'Atlanta Hawks' },
    'BOS' => { 'id' => '2', 'name' => 'Boston Celtics' },
    'BKN' => { 'id' => '17', 'name' => 'Brooklyn Nets' },
    'CHA' => { 'id' => '30', 'name' => 'Charlotte Hornets' },
    'CHI' => { 'id' => '4', 'name' => 'Chicago Bulls' },
    'CLE' => { 'id' => '5', 'name' => 'Cleveland Cavaliers' },
    'DAL' => { 'id' => '6', 'name' => 'Dallas Mavericks' },
    'DEN' => { 'id' => '7', 'name' => 'Denver Nuggets' },
    'GS' => { 'id' => '9', 'name' => 'Golden State Warriors' },
    'IND' => { 'id' => '11', 'name' => 'Indiana Pacers' },
    'LAL' => { 'id' => '13', 'name' => 'Los Angeles Lakers' },
    'MIA' => { 'id' => '14', 'name' => 'Miami Heat' },
    'MIL' => { 'id' => '15', 'name' => 'Milwaukee Bucks' },
    'MIN' => { 'id' => '16', 'name' => 'Minnesota Timberwolves' },
    'NY' => { 'id' => '18', 'name' => 'New York Knicks' },
    'OKC' => { 'id' => '25', 'name' => 'Oklahoma City Thunder' },
    'ORL' => { 'id' => '19', 'name' => 'Orlando Magic' },
    'PHI' => { 'id' => '20', 'name' => 'Philadelphia 76ers' },
    'PHX' => { 'id' => '21', 'name' => 'Phoenix Suns' },
    'POR' => { 'id' => '22', 'name' => 'Portland Trail Blazers' },
    'SAC' => { 'id' => '23', 'name' => 'Sacramento Kings' },
    'SA' => { 'id' => '26', 'name' => 'San Antonio Spurs' },
    'UTA' => { 'id' => '28', 'name' => 'Utah Jazz' },
    'WSH' => { 'id' => '30', 'name' => 'Washington Wizards' }
  }.freeze

  EAST_TEAMS = %w[BOS NY MIL PHI CLE IND ORL MIA ATL WSH CHI].freeze
  WEST_TEAMS = %w[OKC DEN LAL GS DAL PHX MIN SAC POR SA UTA].freeze

  def scoreboard_url(date) = "#{SCOREBOARD_URL}#{date}"

  def team_info(abbr)
    TEAM_INFO[abbr] || { 'id' => abbr, 'name' => abbr }
  end

  def stat(type, name, display, value = nil)
    { 'name' => name, 'type' => type, 'displayValue' => display,
      'value' => value.nil? ? display : value, 'summary' => display }
  end

  def standing_stats(wins, losses, seed)
    games = wins + losses
    pct = games.zero? ? 0 : wins.to_f / games
    [
      stat('total', 'overall', "#{wins}-#{losses}"),
      stat('wins', 'wins', wins.to_s, wins),
      stat('losses', 'losses', losses.to_s, losses),
      stat('winpercent', 'winPercent', pct.round(3).to_s.sub(/\A0\./, '.'), pct),
      stat('gamesbehind', 'gamesBehind', '-', 0),
      stat('streak', 'streak', 'W1', 'W1'),
      stat('pointdifferential', 'pointDifferential', (wins - losses).to_s, wins - losses),
      stat('playoffseed', 'playoffSeed', seed.to_s, seed),
      stat('lasttengames', 'lastTenGames', '5-5', '5-5')
    ]
  end

  def standing_entry(abbr, wins, losses, seed)
    info = team_info(abbr)
    {
      'team' => { 'id' => info['id'], 'abbreviation' => abbr, 'displayName' => info['name'] },
      'stats' => standing_stats(wins, losses, seed)
    }
  end

  def standings_doc
    east = EAST_TEAMS.each_with_index.map do |abbr, index|
      standing_entry(abbr, 20 - index, 8 + index, index + 1)
    end
    west = WEST_TEAMS.each_with_index.map do |abbr, index|
      standing_entry(abbr, 21 - index, 7 + index, index + 1)
    end
    {
      'season' => { 'displayName' => '2026-27' },
      'children' => [
        { 'name' => 'Eastern Conference', 'standings' => { 'entries' => east } },
        { 'name' => 'Western Conference', 'standings' => { 'entries' => west } }
      ]
    }
  end

  def competitor(abbr, home_away, score)
    info = team_info(abbr)
    {
      'homeAway' => home_away,
      'winner' => nil,
      'team' => { 'id' => info['id'], 'abbreviation' => abbr, 'displayName' => info['name'] },
      'score' => { 'displayValue' => score, 'value' => score.to_i }
    }
  end

  def status_type(state, name, completed: false, short_detail: '')
    {
      'id' => '1', 'name' => name, 'state' => state, 'completed' => completed,
      'description' => name, 'detail' => name, 'shortDetail' => short_detail
    }
  end

  def game_event(id, date, away, home, state:, name:, completed:, short_detail:,
                 away_score: '0', home_score: '0', period: nil, display_clock: nil)
    competition = {
      'id' => "comp-#{id}", 'date' => date,
      'status' => {
        'clock' => 0.0, 'displayClock' => display_clock, 'period' => period,
        'type' => status_type(state, name, completed: completed, short_detail: short_detail)
      },
      'competitors' => [
        competitor(home, 'home', home_score),
        competitor(away, 'away', away_score)
      ]
    }
    {
      'id' => id.to_s, 'uid' => "event-#{id}", 'date' => date,
      'name' => "#{team_info(away)['name']} at #{team_info(home)['name']}",
      'competitions' => [competition]
    }
  end

  def scoreboard_doc(events)
    { 'season' => { 'displayName' => '2026-27' }, 'events' => events }
  end

  def local_date(offset)
    reference.in_time_zone(zone).to_date + offset
  end

  def scoreboard_dates
    [local_date(-1), local_date(0), local_date(1)].map { |date| date.strftime('%Y%m%d') }
  end

  let(:mocks) do
    yesterday = zone.local(2026, 12, 18, 19, 0).iso8601
    today_final = zone.local(2026, 12, 19, 13, 0).iso8601
    today_live = zone.local(2026, 12, 19, 15, 30).iso8601
    today_scheduled = zone.local(2026, 12, 19, 19, 0).iso8601
    tomorrow = zone.local(2026, 12, 20, 19, 0).iso8601

    {
      STANDINGS_URL => { json: standings_doc },
      scoreboard_url(scoreboard_dates[0]) => {
        json: scoreboard_doc([
          game_event('401000001', yesterday, 'NY', 'MIL', state: 'post', name: 'STATUS_FINAL',
                     completed: true, short_detail: 'Final', away_score: '90', home_score: '100')
        ])
      },
      scoreboard_url(scoreboard_dates[1]) => {
        json: scoreboard_doc([
          game_event('401000002', today_scheduled, 'NY', 'MIL', state: 'pre',
                     name: 'STATUS_SCHEDULED', completed: false, short_detail: '7:00 PM PT'),
          game_event('401000003', today_live, 'WSH', 'BKN', state: 'in',
                     name: 'STATUS_IN_PROGRESS', completed: false, short_detail: '2:15 - 4th',
                     away_score: '98', home_score: '95', period: 4, display_clock: '2:15'),
          game_event('401000004', today_final, 'POR', 'CHA', state: 'post',
                     name: 'STATUS_FINAL', completed: true, short_detail: 'Final/OT',
                     away_score: '119', home_score: '108')
        ])
      },
      scoreboard_url(scoreboard_dates[2]) => {
        json: scoreboard_doc([
          game_event('401000005', tomorrow, 'DAL', 'PHX', state: 'pre',
                     name: 'STATUS_SCHEDULED', completed: false, short_detail: '7:00 PM MT')
        ])
      }
    }
  end

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows playoff seeds and today\'s games' do
    screen = trmnl.render(mocks:, custom_fields:, now:)

    expect(screen).to have_text('Eastern Conference')
    expect(screen).to have_text('Western Conference')
    expect(screen).to have_text('Boston Celtics')
    expect(screen).to have_text('Oklahoma City Thunder')
    expect(screen).to have_text('Today')
    expect(screen).to have_text('3 games')
    expect(screen).to have_text('1 live')
    expect(screen).to have_text('CHA 108 - POR 119')
    expect(screen).to have_text('BKN 95 - WSH 98')
    expect(screen).to have_text('MIL vs NY')
    expect(screen).to have_text('Scheduled')
    expect(screen).not_to have_text('MIL 100 - NY 90')
    expect(screen).not_to have_text('PHX vs DAL')
    expect(screen).not_to have_text('Chicago Bulls')
    expect(screen).to have_no_problems
  end

  it 'transforms standings and scoreboards into dashboard data' do
    result = trmnl.transform(mocks:, custom_fields:, now:)

    expect(result.error).to be_nil
    expect(result.data['season_label']).to eq('2026-27')
    expect(result.data['east'].length).to eq(10)
    expect(result.data['west'].length).to eq(10)
    expect(result.data['east'].first['abbr']).to eq('BOS')
    expect(result.data['east'].first['seed']).to eq('1')
    expect(result.data['east'].map { |team| team['abbr'] }).to include('ATL')
    expect(result.data['east'].map { |team| team['abbr'] }).not_to include('CHI')
    expect(result.data['west'].map { |team| team['abbr'] }).to include('SA')
    expect(result.data['west'].map { |team| team['abbr'] }).not_to include('UTA')
    expect(result.data['game_count']).to eq(3)
    expect(result.data['live_count']).to eq(1)
    expect(result.data['games'].map { |game| game['status_kind'] })
      .to eq(%w[final live scheduled])
    expect(result.data['games'].first['headline']).to eq('CHA 108 - POR 119')
    expect(result.data['games'].first['detail_label']).to eq('CHA vs POR - Final/OT')
    expect(result.data['games'][1]['detail_label']).to eq('BKN vs WSH - Q4 2:15')
    expect(result.data['games'].last['detail_label']).to eq('Scheduled')
    expect(result.data['standings_error']).to be(false)
    expect(result.data['games_error']).to be(false)
  end

  it 'shows unavailable states when ESPN payloads are empty' do
    empty = { json: {} }
    dates = scoreboard_dates
    screen = trmnl.render(mocks: {
      STANDINGS_URL => empty,
      scoreboard_url(dates[0]) => empty,
      scoreboard_url(dates[1]) => empty,
      scoreboard_url(dates[2]) => empty
    }, custom_fields:, now:)

    expect(screen).to have_text('NBA unavailable')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end
end
