// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, the filters, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan, the live-token view and the model sandbox. No network:
// every byte it shows is in data.js. The page recomputes each row's implied value from the
// snapshot figures with the same function main.ts runs, so the page and board.json agree.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', chain: 'all', watchlistOnly: false, minTvl: 0,
    tab: 'board', sort: 'implied', dir: -1, selected: null,
    sandbox: { growth: DATA.model.growth_weight, maturity: DATA.model.maturity_range },
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model in one function: implied = tvl x categoryMultiple x growthMult x maturityMult x
  // breadthMult. categoryMultiple is the median market-cap/TVL of the live-token protocols in
  // the row's category, computed from the snapshot and carried in data.js.
  function impliedOf(row, growthWeight, maturityRange) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * growthWeight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * maturityRange;
    var breadth = 1 + Math.min(Math.max((row.chains || []).length - 1, 0), m.breadth_max_chains) * m.breadth_per_chain;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity * breadth));
  }
  function multipliersOf(row) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    return {
      growthPct: growth,
      growthMult: 1 + (growth / 100) * m.growth_weight,
      maturityMult: m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range,
      breadthMult: 1 + Math.min(Math.max((row.chains || []).length - 1, 0), m.breadth_max_chains) * m.breadth_per_chain,
    };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL
  // and age decide the action, the capital, the hold and every cost and time. No name is
  // special-cased, so the plan the drawer shows is the plan board.json carries.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasNote(chain) {
    if (chain === 'Ethereum') return 'about $8 of gas';
    if (chain === 'Solana') return 'under $0.10 of gas';
    if (['Base', 'Arbitrum', 'Optimism', 'Polygon', 'zkSync Era', 'Linea', 'Scroll', 'Blast', 'Mode'].indexOf(chain) >= 0) return 'about $1 of gas';
    return 'about $2 of gas';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the vault shares.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the supply position open.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('aggregator') >= 0) return 'Deposit $' + capital + " of USDC into " + name + "'s main strategy on " + chain + ' and keep the receipt.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the yield-bearing asset ' + name + ' offers on ' + chain + ' and hold it.';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt token.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy open.';
    if (c.indexOf('payment') >= 0) return 'Route $' + capital + ' of payments through ' + name + ' on ' + chain + ' and keep the receipts.';
    if (c.indexOf('chain') >= 0) return 'Use ' + name + "'s own app on " + chain + ' with $' + capital + ' and keep the position open.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $20 against the supply on ' + name + ' and repay it a week later.';
    if (c.indexOf('dex') >= 0) return 'Swap $25 through ' + name + "'s main pool on " + chain + ' once.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('aggregator') >= 0) return 'Deposit a second, smaller amount into the same ' + name + ' vault a week later, from the same wallet.';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('basis') >= 0) return 'Close the hedge and open one more small position on ' + name + ' the following week.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Add a second, smaller stake through ' + name + ' a week later.';
    if (c.indexOf('rwa') >= 0) return 'Buy a second, smaller amount of the same ' + name + ' asset a week later.';
    if (c.indexOf('prediction') >= 0) return 'Place one more small position on a different ' + name + ' market.';
    return 'Make a second deposit of $25 into ' + name + ' on ' + chain + ' a week later, from the same wallet.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function fundStepFor(p, capital, chain) {
    if (['Base', 'Arbitrum', 'Optimism', 'Polygon', 'zkSync Era', 'Linea', 'Scroll', 'Blast', 'Mode'].indexOf(chain) >= 0) return 'Open a fresh wallet, write its seed phrase on paper kept offline, then bridge $' + capital + " of USDC from Ethereum to " + chain + " with the chain's official bridge; keep this wallet only for farming.";
    return 'Open a fresh wallet, write its seed phrase on paper kept offline, then send $' + capital + ' of USDC to it on ' + chain + '; keep this wallet only for farming.';
  }
  function weeklyActionFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('dex') >= 0) return 'Swap $25 through a different ' + name + ' pool on ' + chain + ' each week, so the wallet shows repeated trading instead of one deposit.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $20 against the supply on ' + name + ' and repay it the following week, then borrow again, so the wallet shows a live credit cycle.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('aggregator') >= 0) return "Check the " + name + " vault's allocation each week and add $25 when the strategy changes, so the wallet tracks the vault instead of sitting idle.";
    if (c.indexOf('rwa') >= 0) return 'Claim the yield the ' + name + ' asset accrued each week and add it back to the same position.';
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('basis') >= 0) return 'Open one small hedged position on ' + name + " each week and close last week's, keeping one live hedge at a time.";
    if (c.indexOf('prediction') >= 0) return 'Place one small position on a new ' + name + ' market each week, and never double the stake on a market you lost.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Add a small top-up stake through ' + name + ' each week, so the stake grows in steps instead of one lump.';
    if (c.indexOf('stable') >= 0) return 'Mint or swap $25 of the stable asset through ' + name + ' each week, from the same wallet.';
    if (c.indexOf('insurance') >= 0) return 'Review the ' + name + ' cover each week and top it up by $25 before it lapses, so the policy never gaps.';
    if (c.indexOf('payment') >= 0) return 'Route $25 of payments through ' + name + ' each week and keep the receipts, so the wallet shows steady use.';
    if (c.indexOf('chain') >= 0) return "Use " + name + "'s own app on " + chain + ' once a week with $25, so the wallet shows steady use.';
    return 'Repeat one qualifying action each week, such as a deposit, a swap or a vote, so the wallet shows steady use instead of one burst.';
  }
  function pointsCheckFor(p) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('dex') >= 0) return "Check " + name + "'s points or fee-share page from its official site, and note which pools pay points; claim only from the link it publishes.";
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return "Check " + name + "'s supply and borrow points from its official site, and note which markets pay points; claim only from the link it publishes.";
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('aggregator') >= 0) return "Check the " + name + " vault's points dashboard from its official site, and note which vaults pay points; claim only from the link it publishes.";
    if (c.indexOf('rwa') >= 0) return "Check the " + name + " asset's rewards page from its official site, and note the yield already accrued; claim only from the link it publishes.";
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('basis') >= 0) return "Check " + name + "'s trading-points page from its official site, and note the volume counted so far; claim only from the link it publishes.";
    if (c.indexOf('prediction') >= 0) return "Check " + name + "'s rewards page from its official site, and note the markets already settled; claim only from the link it publishes.";
    return "Check the protocol's own points or rewards page from its official site, and claim only from the link it publishes; never pay anyone to claim for you.";
  }
  function riskFor(p) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('dex') >= 0) return "Check the pool's impermanent loss after every big price move: if the pair moved more than 20% against the deposit, shrink the position instead of adding to it.";
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Check the health factor on ' + name + ' every week: if it falls below 1.5, top up collateral or repay part of the borrow before a liquidation can trigger.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('aggregator') >= 0) return "Check the " + name + " vault's strategy and audit each week: if the strategy changes without notice or TVL falls 30% in a week, withdraw instead of topping up.";
    if (c.indexOf('rwa') >= 0) return "Check the " + name + " issuer's redemption window and backing report each week: if redemptions pause or backing is unclear, stop adding and plan the exit.";
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('basis') >= 0) return 'Check funding rates and the liquidation price on ' + name + ' before every new position: close the hedge if funding stays above 0.1% a day.';
    if (c.indexOf('prediction') >= 0) return 'Cap every ' + name + ' market at $25 and never chase a lost market: a lost stake is gone, and doubling it only doubles the loss.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Check " + name + "'s unstaking delay before you need the funds: if the delay is longer than the hold you planned, unstake early.";
    if (c.indexOf('stable') >= 0) return "Check the stable asset's peg on " + name + " each week: if it trades more than 2% off peg for a day, stop minting and hold the position.";
    if (c.indexOf('insurance') >= 0) return "Check the " + name + " policy's exclusions before every claim: a loss the policy does not cover is still your loss.";
    return "Check the protocol's audit and TVL trend each week: if TVL falls 30% in a week, unwind in small steps instead of adding.";
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasNote(chain);
    return [
      { text: fundStepFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas + ' to move it', time: '10 minutes to set up' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: secondActionFor(p, chain), cost: '$20 to $25 of capital and ' + gas, time: '10 minutes' },
      { text: weeklyActionFor(p, chain), cost: '$20 to $25 of capital and ' + gas + ' a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity spans more than one snapshot window.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: pointsCheckFor(p), cost: 'no fee to check', time: '10 minutes' },
      { text: riskFor(p), cost: 'no fee to check', time: '10 minutes a week' },
      { text: 'Log the wallet, the dates and every transaction hash, then plan the exit: unwind in small steps and bridge back to ' + chain + "'s main asset.", cost: 'nothing but the log', time: '5 minutes to log' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('watchlist')) state.watchlistOnly = params.get('watchlist') === '1';
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.watchlistOnly) params.set('watchlist', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.watchlistOnly && !r.watchlist) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -Infinity : a.age_days; bv = b.age_days === null ? -Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama protocol index'),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    var top = DATA.rows[0];
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', null,
          'The watchlist is the floor: every protocol with at least ', el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M' }),
          ' of TVL and no token on record. The early radar adds ', el('b', { text: String(DATA.early_size) }),
          ' more pre-token protocols below that floor, every one of them checked against the same rule — no wrapped, staked or bridged product of a token that already trades. ',
          top ? el('span', { text: 'Top of the board: ' + top.name + ' at ' + fmtUsd(top.implied_value_usd) + ' implied.' }) : null
        )
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Total implied value' }), el('b', { text: fmtUsd(DATA.total_implied_usd) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });
    var tvl = el('select', { id: 'mintvl', 'aria-label': 'Minimum TVL' },
      [['0', 'Any TVL'], ['50000000', 'TVL $50M+'], ['100000000', 'TVL $100M+'], ['500000000', 'TVL $500M+'], ['1000000000', 'TVL $1B+']].map(function (o) {
        return el('option', { value: o[0], text: o[1], selected: Number(o[0]) === state.minTvl ? 'selected' : null });
      })
    );
    tvl.addEventListener('change', function () { state.minTvl = Number(tvl.value); writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'watchlist', checked: state.watchlistOnly ? 'checked' : null });
    wl.addEventListener('change', function () { state.watchlistOnly = wl.checked; writeHash(); render(); });
    function tabBtn(tab, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label, onclick: function () { state.tab = tab; writeHash(); render(); } });
    }
    var countText = state.tab === 'board' ? rows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : 'the model, its comps and a sandbox';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('label', { for: 'mintvl', text: 'Min TVL' }), tvl),
      el('label', { class: 'check', for: 'watchlist' }, wl, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'View' }), el('div', { class: 'tabs' }, tabBtn('board', 'Board'), tabBtn('live', 'Live token'), tabBtn('model', 'Model'))),
      el('span', { class: 'count', text: countText })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function chartStrip() {
    var top = DATA.rows.slice(0, 10);
    var max = top.length ? top[0].implied_value_usd : 1;
    var cats = {};
    DATA.rows.forEach(function (r) {
      var k = r.category || 'Other';
      if (!cats[k]) cats[k] = { n: 0, sum: 0 };
      cats[k].n += 1;
      cats[k].sum += r.implied_value_usd;
    });
    var catList = Object.keys(cats).map(function (k) { return { name: k, n: cats[k].n, sum: cats[k].sum }; })
      .sort(function (a, b) { return b.sum - a.sum; }).slice(0, 6);
    var catMax = catList.length ? catList[0].sum : 1;
    return el('section', { class: 'charts', 'aria-label': 'Top protocols and categories at a glance' },
      el('div', { class: 'chart-card' },
        el('h2', { text: 'Top 10 by implied value' }),
        top.map(function (r) {
          return el('div', { class: 'chart-row' },
            el('span', { class: 'chart-name', text: r.rank + '. ' + r.name }),
            el('div', { class: 'bar wide', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }));
        })
      ),
      el('div', { class: 'chart-card' },
        el('h2', { text: 'Implied value by category' }),
        catList.map(function (c) {
          return el('div', { class: 'chart-row' },
            el('span', { class: 'chart-name', text: c.name + ' (' + c.n + ')' }),
            el('div', { class: 'bar wide', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((c.sum / catMax) * 100)) + '%' })),
            el('span', { class: 'num', text: fmtUsd(c.sum) }));
        })
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlistOnly = false; state.minTvl = 0; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows.length ? DATA.rows[0].implied_value_usd || 1 : 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        'data-watchlist': r.watchlist ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.watchlist ? ' · watchlist' : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'badge', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. A green edge marks a watchlist row. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: (r.mcap_usd && r.tvl_usd) ? (r.mcap_usd / r.tvl_usd).toFixed(2) + 'x' : 'n/a' }),
        el('td', null, el('span', { class: 'badge live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking — and their market-cap/TVL ratios are what price the pre-token categories.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var preview = DATA.rows.slice().map(function (r) {
      return { row: r, value: impliedOf(r, state.sandbox.growth, state.sandbox.maturity) };
    }).sort(function (a, b) { return b.value - a.value || (a.row.slug < b.row.slug ? -1 : 1); }).slice(0, 5);
    var growthSlider = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state.sandbox.growth), 'aria-label': 'Growth weight' });
    growthSlider.addEventListener('input', function () { state.sandbox.growth = Number(growthSlider.value); render(); });
    var maturitySlider = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state.sandbox.maturity), 'aria-label': 'Maturity range' });
    maturitySlider.addEventListener('input', function () { state.sandbox.maturity = Number(maturitySlider.value); render(); });
    var compRows = DATA.comps.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.live_n) }),
        el('td', { class: 'num', text: String(c.median_ratio) }),
        el('td', { class: 'num', text: String(c.multiple) })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ', el('b', { text: 'categoryMultiple' }),
        ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ')',
        ' x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ')',
        ' x (1 + min(chains - 1, ' + m.breadth_max_chains + ') x ' + m.breadth_per_chain + ') )'
      ),
      el('p', { class: 'sub', text: 'categoryMultiple is the median market-cap / TVL of the live-token protocols in the same category, taken from this snapshot: 5 or more live protocols use their own median, 3-4 blend it with the global median, fewer use the global median, so one thin category cannot set the price from a single outlier. The multiple is clamped to ' + m.multiple_floor + ' - ' + m.multiple_cap + '. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age counts as ' + m.unknown_age_days + ' days.' }),
      el('h3', { text: 'Try the model: move a weight, watch the top 5 move' }),
      el('div', { class: 'sandbox' },
        el('label', null, 'Growth weight ', el('output', { text: state.sandbox.growth.toFixed(2) }), growthSlider),
        el('label', null, 'Maturity range ', el('output', { text: state.sandbox.maturity.toFixed(2) }), maturitySlider)
      ),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('caption', { class: 'sub', text: 'Top 5 under the sandbox weights — the board itself keeps the published weights.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Board value' }), el('th', { scope: 'col', text: 'Sandbox value' }))),
          el('tbody', null, preview.map(function (p, i) {
            return el('tr', null,
              el('td', { class: 'num', text: String(i + 1) }),
              el('td', null, el('b', { text: p.row.name })),
              el('td', { class: 'num', text: fmtUsd(p.row.implied_value_usd) }),
              el('td', { class: 'num', text: fmtUsd(p.value) })
            );
          }))
        )
      ),
      el('h3', { text: 'Category comps: the market pricing behind every multiple' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Live protocols' }), el('th', { scope: 'col', text: 'Median mcap / TVL' }), el('th', { scope: 'col', text: 'Multiple used' }))),
          el('tbody', null, compRows)
        )
      ),
      el('p', { class: 'note' },
        el('b', { text: 'Read this board honestly: ' }),
        'a protocol "records no token" in the snapshot; that is DefiLlama\u2019s record, not proof it has none. A wrapped or staked product of a token that already trades is off the board by rule. Implied value is this entry\u2019s model, not a price and not a prediction that a token will launch.'
      )
    );
  }

  var detail = el('aside', { class: 'detail', id: 'detail', hidden: '', 'aria-label': 'Protocol detail' });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var mults = multipliersOf(row);
    var recomputed = impliedOf(row, DATA.model.growth_weight, DATA.model.maturity_range);
    var steps = farmSteps(row);
    detail.textContent = '';
    detail.removeAttribute('hidden');
    detail.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { closeDetail(); } })
    ));
    detail.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple (' + (row.category || 'Other') + ', ' + row.category_live_n + ' live)' }), el('b', { class: 'num', text: 'x' + row.category_multiple.toFixed(4) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: 'x' + mults.growthMult.toFixed(4) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: 'x' + mults.maturityMult.toFixed(4) })),
        el('div', null, el('span', { text: 'Breadth multiplier (' + (row.chains || []).length + ' chains)' }), el('b', { class: 'num', text: 'x' + mults.breadthMult.toFixed(4) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('div', { class: 'meter', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(4, Math.round((row.implied_value_usd / (DATA.rows[0].implied_value_usd || 1)) * 100)) + '%' })),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    var peers = DATA.rows.filter(function (x) { return (x.category || 'Other') === (row.category || 'Other'); });
    var catRank = peers.indexOf(row) + 1;
    var catValues = peers.map(function (x) { return x.implied_value_usd; }).sort(function (a, b) { return a - b; });
    var catMedian = catValues.length % 2 ? catValues[Math.floor(catValues.length / 2)] : (catValues[catValues.length / 2 - 1] + catValues[catValues.length / 2]) / 2;
    var catTotal = peers.reduce(function (s, x) { return s + x.implied_value_usd; }, 0);
    var prevRow = null, nextRow = null;
    DATA.rows.forEach(function (x) { if (x.rank === row.rank - 1) prevRow = x; if (x.rank === row.rank + 1) nextRow = x; });
    detail.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Where it stands' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Rank in ' + (row.category || 'Other') }), el('b', { class: 'num', text: '#' + catRank + ' of ' + peers.length })),
        el('div', null, el('span', { text: 'Category median implied value' }), el('b', { class: 'num', text: fmtUsd(catMedian) })),
        el('div', null, el('span', { text: 'Share of its category' }), el('b', { class: 'num', text: (100 * row.implied_value_usd / catTotal).toFixed(1) + '%' })),
        el('div', null, el('span', { text: 'Share of the whole board' }), el('b', { class: 'num', text: (100 * row.implied_value_usd / DATA.total_implied_usd).toFixed(1) + '%' }))
      ),
      el('div', { class: 'pager' },
        prevRow ? el('button', { class: 'button', type: 'button', text: '← #' + prevRow.rank + ' ' + prevRow.name, onclick: function () { openDetail(prevRow.slug); } }) : el('span', { class: 'sub', text: 'Top of the board' }),
        nextRow ? el('button', { class: 'button', type: 'button', text: '#' + nextRow.rank + ' ' + nextRow.name + ' →', onclick: function () { openDetail(nextRow.slug); } }) : el('span', { class: 'sub', text: 'Bottom of the board' })
      )
    ));
    detail.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    detail.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Before you farm it' }),
      el('p', { class: 'sub', text: 'This protocol records no token. That is the snapshot\u2019s record, not a promise of a launch. Never pay anyone to claim for you, and never send funds to an address from a message or a search ad.' })
    ));
  }

  function closeDetail() {
    state.selected = null;
    detail.setAttribute('hidden', '');
    writeHash();
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    if (state.tab === 'board') shell.appendChild(chartStrip());
    if (state.tab === 'board') shell.appendChild(boardTable());
    else if (state.tab === 'live') shell.appendChild(liveTable());
    else shell.appendChild(modelPanel());
    if (state.tab === 'board') shell.appendChild(modelPanel());
    app.appendChild(shell);
    if (!detail.isConnected) app.appendChild(detail);
    app.setAttribute('aria-busy', 'false');
    if (state.selected) openDetail(state.selected);
    else detail.setAttribute('hidden', '');
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !detail.hasAttribute('hidden')) closeDetail();
  });
})();
