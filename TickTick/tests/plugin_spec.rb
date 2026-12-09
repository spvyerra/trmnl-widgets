# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'TickTick' do
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }

  TASKS_URL = 'https://api.ticktick.com/open/v1/task/filter'
  PROJECTS_URL = 'https://api.ticktick.com/open/v1/project'

  def build_tasks(reference)
    zone = ActiveSupport::TimeZone['America/Los_Angeles']
    day = reference.in_time_zone(zone).to_date

    task = lambda do |offset, hour, minute, title, project_id, all_day: false, status: 0|
      due = zone.local(day.year, day.month, day.day, hour, minute) + offset.days
      {
        'id' => "#{project_id}-#{offset}-#{title}", 'projectId' => project_id, 'title' => title,
        'isAllDay' => all_day, 'dueDate' => due.iso8601, 'timeZone' => zone.name,
        'priority' => 0, 'status' => status, 'sortOrder' => 0, 'kind' => 'TEXT'
      }
    end

    [
      task.call(-2, 9, 0, 'Old overdue task', 'p1'),
      task.call(-1, 18, 30, 'Yesterday task', 'p1'),
      task.call(0, 0, 0, 'Today all day', 'p2', all_day: true),
      task.call(0, 15, 0, 'Today timed', 'p1'),
      task.call(1, 10, 0, 'Tomorrow task', 'p2'),
      task.call(2, 9, 0, 'Day after task', 'p1'),
      task.call(5, 9, 0, 'Next week task', 'p1'),
      task.call(20, 9, 0, 'Too far task', 'p1'),
      task.call(1, 11, 0, 'Completed task', 'p1', status: 2),
      {
        'id' => 'p2-none', 'projectId' => 'p2', 'title' => 'Someday task', 'isAllDay' => false,
        'timeZone' => zone.name, 'priority' => 0, 'status' => 0, 'sortOrder' => 0, 'kind' => 'TEXT'
      }
    ]
  end

  let(:mocks) do
    {
      TASKS_URL => { json: build_tasks(reference) },
      PROJECTS_URL => { json: [
        { 'id' => 'p1', 'name' => 'Work' },
        { 'id' => 'p2', 'name' => 'Personal' }
      ] }
    }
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
    expect(screen).to have_text('Work')
    expect(screen).to have_text('Personal')
    expect(screen).not_to have_text('Next week task')
    expect(screen).not_to have_text('Too far task')
    expect(screen).not_to have_text('Someday task')
    expect(screen).not_to have_text('Completed task')
    expect(screen).to have_no_problems
  end

  it 'shows the empty state when there are no undone tasks' do
    screen = trmnl.render(mocks: { TASKS_URL => { json: [] } }, now:, custom_fields:)

    expect(screen).to have_text('No undone tasks')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end
end
