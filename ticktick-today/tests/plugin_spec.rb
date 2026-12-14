# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'TickTick Today' do
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }
  let(:zone) { ActiveSupport::TimeZone['America/Los_Angeles'] }
  let(:day) { reference.in_time_zone(zone).to_date }
  let(:weekday_code) { %w[SU MO TU WE TH FR SA][day.wday] }
  let(:today_stamp) { day.strftime('%Y%m%d').to_i }
  let(:today_key) { day.iso8601 }

  PROJECTS_URL = 'https://api.ticktick.com/open/v1/project'
  HABITS_URL = 'https://api.ticktick.com/open/v1/habit'
  TASKS_URL = 'https://api.ticktick.com/open/v1/task/filter'
  CHECKINS_URL = 'https://api.ticktick.com/open/v1/habit/checkins*'

  INBOX = 'inbox115209024'
  RESEARCH = '9a424c03ba2183847e0d02bd'

  def build_projects
    [
      { 'id' => INBOX, 'name' => 'Inbox', 'closed' => false },
      { 'id' => RESEARCH, 'name' => 'Research', 'closed' => false }
    ]
  end

  def build_habits
    created = (reference - 40.days).iso8601
    [
      { 'id' => 'habit-times', 'name' => 'Times habit',
        'repeatRule' => 'RRULE:FREQ=WEEKLY;INTERVAL=1;TT_TIMES=3',
        'status' => 0, 'sortOrder' => 0, 'createdTime' => created },
      { 'id' => 'habit-read', 'name' => 'Read', 'repeatRule' => 'RRULE:FREQ=DAILY;INTERVAL=1',
        'status' => 0, 'sortOrder' => 1, 'goal' => 1, 'createdTime' => created },
      { 'id' => 'habit-water', 'name' => 'Water', 'repeatRule' => 'RRULE:FREQ=DAILY;INTERVAL=1',
        'status' => 0, 'sortOrder' => 2, 'goal' => 8, 'unit' => 'glasses', 'createdTime' => created },
      { 'id' => 'habit-weekly', 'name' => 'Weekly review',
        'repeatRule' => "RRULE:FREQ=WEEKLY;BYDAY=#{weekday_code};WKST=SU;INTERVAL=1",
        'status' => 0, 'sortOrder' => 3, 'createdTime' => created },
      { 'id' => 'habit-custom', 'name' => 'Custom day',
        'repeatRule' => "ERULE:NAME=CUSTOM;BYDATE=#{(day + 1).strftime('%Y%m%d')}",
        'status' => 0, 'sortOrder' => 4, 'createdTime' => created },
      { 'id' => 'habit-off', 'name' => 'Day off', 'repeatRule' => 'RRULE:FREQ=DAILY;INTERVAL=1',
        'status' => 0, 'sortOrder' => 5, 'exDates' => [day.strftime('%Y%m%d')], 'createdTime' => created },
      { 'id' => 'habit-old', 'name' => 'Archived habit', 'repeatRule' => 'RRULE:FREQ=DAILY;INTERVAL=1',
        'status' => 1, 'archivedTime' => reference.iso8601, 'createdTime' => created }
    ]
  end

  def build_checkins
    [
      { 'habitId' => 'habit-read', 'year' => day.year,
        'checkins' => [{ 'stamp' => today_stamp, 'value' => 1, 'goal' => 1, 'status' => 2 }] },
      { 'habitId' => 'habit-water', 'year' => day.year,
        'checkins' => [{ 'stamp' => today_stamp, 'value' => 3, 'goal' => 8, 'status' => 0 }] }
    ]
  end

  def build_tasks
    task = lambda do |offset, hour, minute, title, project_id, all_day: false, status: 0, due: true|
      due_time = zone.local(day.year, day.month, day.day, hour, minute) + offset.days
      {
        'id' => "#{project_id}-#{offset}-#{title}", 'projectId' => project_id, 'title' => title,
        'isAllDay' => all_day, 'dueDate' => due ? due_time.iso8601 : nil, 'timeZone' => zone.name,
        'priority' => 0, 'status' => status, 'sortOrder' => 0, 'kind' => 'TEXT'
      }.compact
    end

    [
      task.call(-2, 9, 0, 'Old overdue task', INBOX),
      task.call(0, 0, 0, 'Today all day', RESEARCH, all_day: true),
      task.call(0, 15, 0, 'Today timed', INBOX),
      task.call(1, 10, 0, 'Tomorrow task', INBOX),
      task.call(0, 16, 0, 'Completed task', INBOX, status: 2),
      task.call(0, 17, 0, 'Someday task', INBOX, due: false)
    ]
  end

  let(:mocks) do
    {
      PROJECTS_URL => { json: build_projects },
      HABITS_URL => { json: build_habits },
      TASKS_URL => { json: build_tasks },
      CHECKINS_URL => { json: build_checkins }
    }
  end

  let(:empty_mocks) do
    {
      PROJECTS_URL => { json: [] },
      HABITS_URL => { json: [] },
      TASKS_URL => { json: [] },
      CHECKINS_URL => { json: [] }
    }
  end

  let(:custom_fields) { { 'api_token' => 'test-token' } }

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows overdue and today tasks plus today\'s habit status' do
    screen = trmnl.render(mocks:, now:, custom_fields:)

    expect(screen).to have_text('Overdue')
    expect(screen).to have_text('Today')
    expect(screen).to have_text('Habits left')
    expect(screen).to have_text('Habits done')
    expect(screen).to have_text('Old overdue task')
    expect(screen).to have_text('Today all day')
    expect(screen).to have_text('Today timed')
    expect(screen).to have_text('Times habit')
    expect(screen).to have_text('3x/week')
    expect(screen).to have_text('Read')
    expect(screen).to have_text('Water')
    expect(screen).to have_text('3/8 glasses')
    expect(screen).to have_text('Weekly review')
    expect(screen).to have_text('Inbox')
    expect(screen).to have_text('Research')
    expect(screen).not_to have_text('Tomorrow task')
    expect(screen).not_to have_text('Completed task')
    expect(screen).not_to have_text('Someday task')
    expect(screen).not_to have_text('Custom day')
    expect(screen).not_to have_text('Day off')
    expect(screen).not_to have_text('Archived habit')
    expect(screen).to have_no_problems
  end

  it 'shows the empty state when TickTick has nothing due' do
    screen = trmnl.render(mocks: empty_mocks, now:, custom_fields:)

    expect(screen).to have_text('No overdue tasks')
    expect(screen).to have_text('No tasks today')
    expect(screen).to have_text('No habits left')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end

  it 'asks for an API token when the custom field is empty' do
    screen = trmnl.render(mocks:, now:, custom_fields: { 'api_token' => '' })

    expect(screen).to have_text('Add TickTick API token')
    expect(screen).to have_no_problems
  end
end
