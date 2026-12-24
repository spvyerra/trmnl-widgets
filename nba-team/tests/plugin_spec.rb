# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'NBA Team' do
  let(:reference) { Time.utc(2026, 12, 19, 20, 0, 0) }
  let(:now) { reference.iso8601 }
  let(:zone) { ActiveSupport::TimeZone['America/Los_Angeles'] }

  SCHEDULE_BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams'
  STANDINGS_URL = 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings'

  TEAM_INFO = {
    'BOS' => { 'id' => '2', 'name' => 'Boston Celtics' },
    'ATL' => { 'id' => '1', 'name' => 'Atlanta Hawks' },
    'WSH' => { 'id' => '30', 'name' => 'Washington Wizards' },
    'NY' => { 'id' => '18', 'name' => 'New York Knicks' },
    'MIA' => { 'id' => '14', 'name' => 'Miami Heat' }
  }.freeze

  def schedule_url(abbr) = "#{SCHEDULE_BASE}/#{abbr}/schedule"
  def postseason_url(id, season) = "#{SCHEDULE_BASE}/#{id}/schedule?season=#{season}&seasontype=3"

  def team_info(abbr)
    TEAM_INFO[abbr] || { 'id' => abbr, 'name' => abbr }
  end

  def stat(type, name, display, value = nil)
    { 'name' => name, 'type' => type, 'displayValue' => display,
      'value' => value.nil? ? display : value, 'summary' => display }
  end

  def competitor(abbr, home_away, score)
    info = team_info(abbr)
    {
      'homeAway' => home_away,
      'team' => { 'id' => info['id'], 'abbreviation' => abbr, 'displayName' => info['name'] },
      'score' => { 'displayValue' => score, 'value' => score.to_i }
    }
  end

  def status_type(state, name, completed: false, detail: '', short_detail: '')
    {
      'id' => '1', 'name' => name, 'state' => state, 'completed' => completed,
      'description' => name, 'detail' => detail, 'shortDetail' => short_detail
    }
  end

  def game_event(id, date, team_abbr, opponent_abbr, home:, team_score:, opponent_score:,
                 state: 'post', name: 'STATUS_FINAL', completed: true, type_text: 'Standard',
                 short_detail: 'Final')
    followed_home = home ? 'home' : 'away'
    opponent_home = home ? 'away' : 'home'
    competition = {
      'id' => "comp-#{id}", 'date' => date,
      'type' => { 'text' => type_text, 'abbreviation' => 'STD' },
      'status' => { 'type' => status_type(state, name, completed: completed, short_detail: short_detail) },
      'competitors' => [
        competitor(team_abbr, followed_home, team_score),
        competitor(opponent_abbr, opponent_home, opponent_score)
      ]
    }
    { 'id' => id.to_s, 'date' => date, 'competitions' => [competition] }
  end

  def final_game(id, date, team_abbr, opponent_abbr, home:, team_score:, opponent_score:, type_text: 'Standard')
    game_event(id, date, team_abbr, opponent_abbr, home:, team_score:, opponent_score:,
               type_text: type_text)
  end

  def scheduled_game(id, date, team_abbr, opponent_abbr, home:, type_text: 'Standard')
    game_event(id, date, team_abbr, opponent_abbr, home:, team_score: '0', opponent_score: '0',
               state: 'pre', name: 'STATUS_SCHEDULED', completed: false,
               short_detail: '8:00 PM ET', type_text: type_text)
  end

  def schedule_doc(abbr, events)
    info = team_info(abbr)
    {
      'team' => { 'id' => info['id'], 'abbreviation' => abbr, 'displayName' => info['name'],
                  'color' => '008348', 'alternateColor' => '' },
      'season' => { 'displayName' => '2026-27' },
      'timestamp' => reference.iso8601,
      'events' => events
    }
  end

  def standing_stats(wins, losses, pct, games_behind, streak, ppg_for, ppg_against, seed, last_ten)
    [
      stat('total', 'overall', "#{wins}-#{losses}"),
      stat('wins', 'wins', wins.to_s, wins),
      stat('losses', 'losses', losses.to_s, losses),
      stat('winpercent', 'winPercent', pct, pct.delete_prefix('.').to_f / 1000.0),
      stat('gamesbehind', 'gamesBehind', games_behind, games_behind == '-' ? 0 : games_behind.to_f),
      stat('streak', 'streak', streak, streak),
      stat('avgpointsfor', 'avgPointsFor', ppg_for, ppg_for.to_f),
      stat('avgpointsagainst', 'avgPointsAgainst', ppg_against, ppg_against.to_f),
      stat('playoffseed', 'playoffSeed', seed.to_s, seed),
      stat('lasttengames', 'lastTenGames', last_ten, last_ten)
    ]
  end

  def standing_entry(abbr, stats)
    info = team_info(abbr)
    {
      'team' => { 'id' => info['id'], 'abbreviation' => abbr, 'displayName' => info['name'] },
      'stats' => stats
    }
  end

  def standings_doc
    {
      'children' => [
        { 'name' => 'Eastern Conference',
          'standings' => { 'entries' => [
            standing_entry('BOS', standing_stats(20, 8, '.714', '-', 'W8', '113.7', '104.1', 1, '8-2')),
            standing_entry('ATL', standing_stats(15, 13, '.536', '5.0', 'L1', '110.2', '111.0', 7, '5-5')),
            standing_entry('WSH', standing_stats(10, 18, '.357', '10.0', 'L3', '105.4', '112.3', 13, '3-7'))
          ] } },
        { 'name' => 'Western Conference', 'standings' => { 'entries' => [] } }
      ]
    }
  end

  def build_schedule(abbr)
    info = team_info(abbr)
    final_opponent = abbr == 'BOS' ? 'ATL' : 'BOS'
    upcoming_opponent = abbr == 'WSH' ? 'ATL' : 'WSH'
    final_date = zone.local(2026, 12, 18, 19, 0).iso8601
    upcoming_date = zone.local(2026, 12, 21, 19, 0).iso8601

    events = case abbr
             when 'BOS'
               [
                 final_game('401000001', final_date, 'BOS', 'ATL', home: true,
                            team_score: '112', opponent_score: '104'),
                 scheduled_game('401000002', upcoming_date, 'BOS', 'WSH', home: true)
               ]
             when 'ATL'
               [
                 final_game('401000003', final_date, 'ATL', 'BOS', home: false,
                            team_score: '104', opponent_score: '112'),
                 scheduled_game('401000004', upcoming_date, 'ATL', 'WSH', home: true)
               ]
             else
               [
                 final_game('401000005', final_date, 'WSH', 'BOS', home: false,
                            team_score: '99', opponent_score: '110'),
                 scheduled_game('401000006', upcoming_date, 'WSH', 'ATL', home: true)
               ]
             end

    { info['id'] => schedule_doc(abbr, events) }
  end

  let(:mocks) do
    {
      schedule_url('BOS') => { json: build_schedule('BOS')['2'] },
      schedule_url('ATL') => { json: build_schedule('ATL')['1'] },
      schedule_url('WSH') => { json: build_schedule('WSH')['30'] },
      STANDINGS_URL => { json: standings_doc }
    }
  end

  let(:custom_fields) { { 'team' => 'BOS' } }

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows the followed team, recent results, upcoming games, and standings' do
    screen = trmnl.render(mocks:, custom_fields:, now:)

    expect(screen).to have_text('Boston Celtics')
    expect(screen).to have_text('Recent results')
    expect(screen).to have_text('112-104 vs ATL')
    expect(screen).to have_text('W by 8')
    expect(screen).to have_text('Upcoming')
    expect(screen).to have_text('vs WSH')
    expect(screen).to have_text('Standings')
    expect(screen).to have_text('Projected seed')
    expect(screen).to have_no_problems
  end

  it 'shows a live-game banner when a game is in progress' do
    live_date = zone.local(2026, 12, 19, 11, 30).iso8601
    final_date = zone.local(2026, 12, 17, 19, 0).iso8601
    upcoming_date = zone.local(2026, 12, 22, 19, 0).iso8601
    live_mocks = {
      schedule_url('BOS') => {
        json: schedule_doc('BOS', [
          final_game('401000007', final_date, 'BOS', 'ATL', home: true,
                     team_score: '112', opponent_score: '104'),
          game_event('401000008', live_date, 'BOS', 'NY', home: false,
                     team_score: '58', opponent_score: '61',
                     state: 'in', name: 'STATUS_IN_PROGRESS', completed: false,
                     short_detail: 'Q3 4:12'),
          scheduled_game('401000009', upcoming_date, 'BOS', 'WSH', home: true)
        ])
      },
      STANDINGS_URL => { json: standings_doc }
    }

    screen = trmnl.render(mocks: live_mocks, custom_fields:, now:)

    expect(screen).to have_text('58-61')
    expect(screen).to have_text('@ New York Knicks')
    expect(screen).to have_text('Q3 4:12')
    expect(screen).to have_no_problems
  end

  it 'transforms ESPN schedule and standings into dashboard data' do
    result = trmnl.transform(mocks:, custom_fields:, now:)

    expect(result.error).to be_nil
    expect(result.data['team']['abbreviation']).to eq('BOS')
    expect(result.data['standing']['record']).to eq('20-8')
    expect(result.data['recent_games'].first['score_label']).to eq('112-104')
    expect(result.data['recent_games'].first['result']).to eq('W')
    expect(result.data['upcoming_games'].first['opponent_label']).to eq('vs WSH')
    expect(result.data['schedule_error']).to be(false)
    expect(result.data['standings_error']).to be(false)
  end

  it 'merges postseason games during the Apr-Sep window' do
    playoff_now = Time.utc(2026, 5, 1, 17, 0, 0).iso8601
    regular_final = final_game('402000001', zone.local(2026, 4, 15, 19, 0).iso8601,
                                'BOS', 'ATL', home: true, team_score: '101', opponent_score: '99')
    regular_upcoming = scheduled_game('402000002', zone.local(2026, 4, 20, 19, 0).iso8601,
                                      'BOS', 'WSH', home: true)
    playoff_final = final_game('402000003', zone.local(2026, 4, 30, 19, 0).iso8601,
                               'BOS', 'NY', home: false, team_score: '110', opponent_score: '105',
                               type_text: 'Round of 16')
    playoff_upcoming = scheduled_game('402000004', zone.local(2026, 5, 3, 19, 0).iso8601,
                                      'BOS', 'MIA', home: true, type_text: 'Conference Semifinals')

    playoff_mocks = {
      schedule_url('BOS') => { json: schedule_doc('BOS', [regular_final, regular_upcoming]) },
      postseason_url('2', 2026) => { json: schedule_doc('BOS', [playoff_final, playoff_upcoming]) },
      STANDINGS_URL => { json: standings_doc }
    }

    result = trmnl.transform(mocks: playoff_mocks, custom_fields:, now: playoff_now)

    expect(result.error).to be_nil
    expect(result.data['recent_games'].map { |game| game['opponent_abbr'] }).to include('NY')
    expect(result.data['recent_games'].find { |game| game['opponent_abbr'] == 'NY' }['round_label'])
      .to eq('Round of 16')
    expect(result.data['upcoming_games'].map { |game| game['opponent_abbr'] }).to include('MIA')
    expect(result.data['upcoming_games'].find { |game| game['opponent_abbr'] == 'MIA' }['round_label'])
      .to eq('Conference Semifinals')
  end
end
