# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'Stock Prices' do
def closes(rise)
  (0..299).map { |i| rise.call(i) }
end

SPARK_URL = 'https://query2.finance.yahoo.com/v8/finance/spark?symbols=AAPL,MSFT&range=2y&interval=1d'

# Sample Yahoo Finance spark payload in the shape v8/finance/spark returns:
# one entry per symbol with a daily close array. AAPL rises $1/session,
# MSFT falls $0.25/session, so every lookback has a known move.
def spark_payload
  {
    'AAPL' => { 'close' => closes(->(i) { 100 + i }) },
    'MSFT' => { 'close' => closes(->(i) { 500 - i * 0.25 }) }
  }
end

let(:custom_fields) { { 'tickers' => 'AAPL,MSFT' } }
let(:mocks) { { SPARK_URL => { json: spark_payload } } }

# Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
it_behaves_like 'a publishable recipe'

it 'lists each ticker with price and daily/weekly/monthly/yearly moves' do
  screen = trmnl.render(mocks:, custom_fields:)

  expect(screen).to have_text('AAPL')
  expect(screen).to have_text('399.00')
  expect(screen).to have_text('+$1.00 (+0.25%)')
  expect(screen).to have_text('+$5.00 (+1.27%)')
  expect(screen).to have_text('+$21.00 (+5.56%)')
  expect(screen).to have_text('+$252 (+171.4%)')
  expect(screen).to have_text('MSFT')
  expect(screen).to have_text('425.25')
  expect(screen).to have_text('-$0.25 (-0.06%)')
  expect(screen).to have_no_problems.and(have_no_leaked_text)
end

it 'shapes the transform output' do
  result = trmnl.transform(mocks:, custom_fields:)

  expect(result.error).to be_nil
  expect(result.data['count']).to eq(2)
  expect(result.data['period_labels']).to eq(%w[Daily Weekly Monthly Yearly])
  stocks = result.data['stocks']
  expect(stocks.map { |s| s['symbol'] }).to eq(%w[AAPL MSFT])
  expect(stocks.first['periods'].map { |p| p['key'] }).to eq(%w[daily weekly monthly yearly])
  expect(stocks.first['periods'].first['dir']).to eq('up')
  expect(stocks.last['periods'].first['dir']).to eq('down')
end

it 'marks periods without enough history' do
  payload = spark_payload.merge('NEW' => { 'close' => [10.0, 11.0, 12.0] })
  result = trmnl.transform(mocks: { SPARK_URL => { json: payload } }, custom_fields:)

  new = result.data['stocks'].find { |s| s['symbol'] == 'NEW' }
  expect(new['periods'].first['cell']).to eq('+$1.00 (+9.09%)')
  expect(new['periods'][1]['cell']).to eq('—')
end

it 'drops entries without closes and sorts by symbol' do
  payload = spark_payload.merge('ZZZ' => { 'error' => 'Not Found' })
  result = trmnl.transform(mocks: { SPARK_URL => { json: payload } }, custom_fields:)

  expect(result.data['stocks'].map { |s| s['symbol'] }).to eq(%w[AAPL MSFT])
end

it 'shows the empty state when nothing comes back' do
  screen = trmnl.render(mocks: { SPARK_URL => { json: {} } }, custom_fields:)

  expect(screen).to have_text('Prices unavailable')
  expect(screen).to have_no_problems.and(have_no_leaked_text)
end
end
