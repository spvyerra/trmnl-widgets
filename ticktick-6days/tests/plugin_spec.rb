# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'TickTick 6 Days' do
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }

  TASKS_URL = 'https://api.ticktick.com/open/v1/task/filter'

  # Task objects in the shape POST /open/v1/task/filter returns, dated relative
  # to the example's reference time so nothing goes stale.
  def build_tasks(reference)
    zone = ActiveSupport::TimeZone['America/Los_Angeles']
    day = reference.in_time_zone(zone).to_date

    task = lambda do |offset, hour, minute, title, all_day: false, status: 0, due: true|
      due_time = zone.local(day.year, day.month, day.day, hour, minute) + offset.days
      {
        'id' => "#{offset}-#{title}", 'projectId' => 'inbox115209024', 'title' => title,
        'isAllDay' => all_day, 'dueDate' => due ? due_time.iso8601 : nil, 'timeZone' => zone.name,
        'priority' => 0, 'status' => status, 'sortOrder' => 0, 'kind' => 'TEXT'
      }.compact
    end

    [
      task.call(-1, 9, 0, 'Overdue task'),
      task.call(0, 9, 0, 'Today task'),
      task.call(1, 9, 0, 'Tomorrow morning', all_day: true),
      task.call(1, 15, 30, 'Tomorrow afternoon'),
      task.call(2, 10, 0, 'Plus two task'),
      task.call(3, 8, 0, 'Plus three early'),
      task.call(3, 18, 0, 'Plus three late'),
      task.call(4, 12, 0, 'Plus four task'),
      task.call(5, 12, 0, 'Plus five task'),
      task.call(6, 12, 0, 'Plus six task'),
      task.call(7, 12, 0, 'Next week task'),
      task.call(2, 11, 0, 'Completed task', status: 2),
      task.call(2, 12, 0, 'Someday task', due: false)
    ]
  end

  let(:mocks) do
    { TASKS_URL => { json: build_tasks(reference) } }
  end

  let(:empty_mocks) do
    { TASKS_URL => { json: [] } }
  end

  let(:custom_fields) { { 'api_token' => 'test-token' } }

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows undone tasks in six day columns from tomorrow through six days out' do
    screen = trmnl.render(mocks:, now:, custom_fields:)

    zone = ActiveSupport::TimeZone['America/Los_Angeles']
    base = reference.in_time_zone(zone).to_date
    (1..6).each do |offset|
      expect(screen).to have_text((base + offset.days).strftime('%a, %b %-d'))
    end

    expect(screen).to have_text('Tomorrow morning')
    expect(screen).to have_text('Tomorrow afternoon')
    expect(screen).to have_text('All day')
    expect(screen).to have_text('Plus two task')
    expect(screen).to have_text('Plus three early')
    expect(screen).to have_text('Plus three late')
    expect(screen).to have_text('Plus four task')
    expect(screen).to have_text('Plus five task')
    expect(screen).to have_text('Plus six task')
    expect(screen).not_to have_text('Today task')
    expect(screen).not_to have_text('Overdue task')
    expect(screen).not_to have_text('Next week task')
    expect(screen).not_to have_text('Completed task')
    expect(screen).not_to have_text('Someday task')
    expect(screen).to have_no_problems
  end

  it 'shows empty cells when no tasks fall in the window' do
    screen = trmnl.render(mocks: empty_mocks, now:, custom_fields:)

    expect(screen).to have_text('No tasks')
    expect(screen).to have_text('0 tasks')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end

  it 'asks for an API token when the custom field is empty' do
    screen = trmnl.render(mocks:, now:, custom_fields: { 'api_token' => '' })

    expect(screen).to have_text('Add TickTick API token')
    expect(screen).to have_no_problems
  end
end
