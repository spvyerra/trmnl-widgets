# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'TickTick' do
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }

  TASKS_URL = 'https://api.ticktick.com/open/v1/task/filter'

  INBOX = 'inbox115209024'
  RESEARCH = '9a424c03ba2183847e0d02bd'

  # Task objects in the shape POST /open/v1/task/filter returns, dated relative
  # to the example's reference time so nothing goes stale.
  def build_tasks(reference)
    zone = ActiveSupport::TimeZone['America/Los_Angeles']
    day = reference.in_time_zone(zone).to_date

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
      task.call(-1, 18, 30, 'Yesterday task', INBOX),
      task.call(0, 0, 0, 'Today all day', RESEARCH, all_day: true),
      task.call(0, 15, 0, 'Today timed', INBOX),
      task.call(1, 10, 0, 'Tomorrow task', RESEARCH),
      task.call(2, 9, 0, 'Day after task', INBOX),
      task.call(5, 9, 0, 'Next week task', INBOX),
      task.call(1, 11, 0, 'Completed task', INBOX, status: 2),
      task.call(1, 12, 0, 'Someday task', INBOX, due: false)
    ]
  end

  let(:mocks) do
    { TASKS_URL => { json: build_tasks(reference) } }
  end

  let(:empty_mocks) do
    { TASKS_URL => { json: [] } }
  end

  let(:custom_fields) { { 'api_token' => 'test-token' } }

  it_behaves_like 'a publishable recipe'

  it 'groups undone tasks into today, tomorrow, and day-after columns' do
    screen = trmnl.render(mocks:, now:, custom_fields:)

    expect(screen).to have_text('Today ·')
    expect(screen).to have_text('Tomorrow ·')
    expect(screen).to have_text('Day after ·')
    expect(screen).to have_text('Overdue')
    expect(screen).to have_text('Yesterday task')
    expect(screen).to have_text('Tomorrow task')
    expect(screen).to have_text('Day after task')
    expect(screen).to have_text('Inbox')
    expect(screen).to have_text('Research')
    expect(screen).not_to have_text('Next week task')
    expect(screen).not_to have_text('Completed task')
    expect(screen).not_to have_text('Someday task')
    expect(screen).to have_no_problems
  end

  it 'shows the empty state when there are no undone tasks' do
    screen = trmnl.render(mocks: empty_mocks, now:, custom_fields:)

    expect(screen).to have_text('No undone tasks')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end
end
