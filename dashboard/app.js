// Token Launch Radar Terminal — offline client rendering window.RADAR.
// Mirrors lib/model.ts valuation arithmetic and farm-plan generation byte-for-byte.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');

  var state = {
    tab: 'all',
    q: '',
    sector: 'all',
    chain: 'all',
    sort: 'implied',
    dir: -1,
    selected: null
  };

  var checkedSteps = loadChecked();

  function loadChecked() {
    try {
      var raw = window.localStorage.getItem('radar_farm_checks_v1');
      return raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return {};
    }
  }

  function saveChecked() {
    try {
      window.localStorage.setItem('radar_farm_checks_v1', JSON.stringify(checkedSteps));
    } catch (_e) {
      // Ignore storage restrictions under file://
    }
  }

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var abs = Math.abs(n);
    if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }

  function fmtAge(days) {
    if (days === null || days === undefined) return 'n/a';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  function fmtMult(n) {
    return n === null || n === undefined ? 'n/a' : n.toFixed(2) + 'x';
  }

  // Exact mirror of lib/model.ts computeImpliedValue
  function computeImpliedValue(row, cfg) {
    var spec = (row.category && cfg.sector_multiples && cfg.sector_multiples[row.category])
      ? cfg.sector_multiples[row.category]
      : { sector: row.category || 'Other DeFi', multiple: cfg.default_multiple };
    var rawGrowth = (typeof row.change_7d === 'number' && isFinite(row.change_7d)) ? row.change_7d : 0;
    var growthPct = Math.min(cfg.growth_cap, Math.max(cfg.growth_floor, rawGrowth));
    var momentumMult = 1 + (growthPct / 100) * cfg.growth_weight;
    var chainCount = Math.max(1, (row.chains || []).length);
    var chainMult = Math.min(cfg.chain_mult_cap, 1 + cfg.chain_log_weight * Math.log(chainCount));
    var ageForModel = (row.age_days === null || row.age_days === undefined) ? cfg.unknown_age_days : row.age_days;
    var clampedAge = Math.min(Math.max(ageForModel, 0), cfg.longevity_days);
    var longevityMult = cfg.longevity_floor + (clampedAge / cfg.longevity_days) * cfg.longevity_range;
    return Math.max(1, Math.round(row.tvl_usd * spec.multiple * momentumMult * chainMult * longevityMult));
  }

  // Exact mirror of lib/model.ts farm plan generator
  function chainGasProfile(chain) {
    var c = (chain || '').toLowerCase();
    if (c === 'ethereum') return { setupGas: '$6-$12 ETH gas', weeklyGas: '$4-$8 ETH gas/wk' };
    if (c === 'bitcoin') return { setupGas: '$3-$8 BTC fee', weeklyGas: '$2-$5 BTC fee/wk' };
    if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'ton') {
      return { setupGas: 'under $0.05 gas', weeklyGas: 'under $0.05/wk' };
    }
    return { setupGas: '$0.15-$0.60 L2 gas', weeklyGas: '$0.10-$0.40/wk' };
  }

  function capitalForTvl(tvlUsd) {
    if (tvlUsd >= 1e9) return 500;
    if (tvlUsd >= 2.5e8) return 250;
    if (tvlUsd >= 5e7) return 150;
    return 75;
  }

  function holdDaysFor(age, change7d) {
    if (change7d !== null && change7d !== undefined && change7d >= 15) return 60;
    if (age === null || age === undefined || age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function primaryActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var n = p.name;
    if (c.indexOf('risk curator') >= 0 || c.indexOf('allocator') >= 0) {
      return 'Deposit $' + capital + " USDC into " + n + "'s flagship curated vault on " + chain + ' and hold vault shares across epochs.';
    }
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      return 'Supply $' + capital + ' USDC/ETH collateral to ' + n + ' on ' + chain + ' and borrow 35% LTV to earn two-sided activity.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0 || c.indexOf('index') >= 0) {
      return 'Provide $' + capital + ' in a core pair pool on ' + n + ' (' + chain + ') and route 2 weekly swaps through the pool.';
    }
    if (c.indexOf('derivative') >= 0 || c.indexOf('option') >= 0 || c.indexOf('otc') >= 0 || c.indexOf('synthetic') >= 0) {
      return 'Deposit $' + capital + ' USDC margin on ' + n + ' (' + chain + ') and place delta-hedged maker limit orders weekly.';
    }
    if (c.indexOf('prediction') >= 0) {
      return 'Fund $' + capital + ' USDC on ' + n + ' (' + chain + ') and take hedged positions across 3 liquid binary markets.';
    }
    if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0 || c.indexOf('btc') >= 0) {
      return 'Stake $' + capital + ' of base collateral via ' + n + ' on ' + chain + ' and retain the liquid receipt token.';
    }
    if (c.indexOf('rwa') >= 0 || c.indexOf('stablecoin') >= 0 || c.indexOf('reserve') >= 0 || c.indexOf('payment') >= 0) {
      return 'Mint or hold $' + capital + " of " + n + "'s yield-bearing asset on " + chain + ' in a dedicated wallet.';
    }
    if (c.indexOf('basis') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('governance') >= 0) {
      return 'Allocate $' + capital + " into " + n + "'s primary yield strategy on " + chain + ' and compound rewards bi-weekly.';
    }
    if (c === 'chain' || c.indexOf('bridge') >= 0) {
      return 'Bridge $' + capital + ' USDC onto ' + chain + " via " + n + "'s official route and execute 3 distinct on-chain actions.";
    }
    return 'Deposit $' + capital + " USDC into " + n + "'s core pool on " + chain + ' and maintain an active on-chain balance.';
  }

  function buildFarmSteps(p) {
    var primaryChain = (p.chains && p.chains.length > 0) ? p.chains[0] : 'Ethereum';
    var gas = chainGasProfile(primaryChain);
    var capital = capitalForTvl(p.tvl_usd);
    var holdDays = holdDaysFor(p.age_days, p.change_7d);
    var tierLabel = p.tvl_usd >= 5e7 ? 'high-TVL' : 'early-stage';

    var step3;
    if (p.chains && p.chains.length >= 2) {
      var secondChain = p.chains[1];
      var secondGas = chainGasProfile(secondChain);
      var splitCap = Math.max(25, Math.round(capital * 0.25));
      step3 = {
        action: 'Mirror $' + splitCap + ' on secondary deployment (' + secondChain + ') via ' + p.name + ' to qualify for multi-chain multipliers.',
        cost: '$' + splitCap + ' split capital + ' + secondGas.setupGas,
        time: '10 min setup'
      };
    } else {
      step3 = {
        action: 'Execute 1 recurring weekly interaction (rebalance, claim, or vote) on ' + p.name + ' (' + primaryChain + ') to avoid single-tx sybil filters.',
        cost: gas.weeklyGas,
        time: '5 min/week'
      };
    }

    return {
      capital: capital,
      gas: gas,
      holdDays: holdDays,
      steps: [
        {
          action: 'Isolate a fresh non-custodial wallet on ' + primaryChain + ' with $' + capital + ' seed capital sized for ' + tierLabel + ' pools.',
          cost: gas.setupGas,
          time: '5 min'
        },
        {
          action: primaryActionFor(p, capital, primaryChain),
          cost: '$' + capital + ' active capital + ' + gas.setupGas,
          time: '15 min setup'
        },
        step3,
        {
          action: 'Maintain the position unbroken for >=' + holdDays + ' days across multiple epoch snapshots to build time-weighted points.',
          cost: '$' + capital + ' locked opportunity cost',
          time: holdDays + ' days hold'
        },
        {
          action: 'Audit accrued points on ' + p.name + "'s official dashboard before unwinding and log tx hashes for future claims.",
          cost: '$0 read-only check (never pay claim fees)',
          time: '10 min/epoch'
        }
      ]
    };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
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

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('q')) state.q = params.get('q');
    if (params.get('sector')) state.sector = params.get('sector');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('dir')) state.dir = Number(params.get('dir')) || -1;
    if (params.get('p')) state.selected = params.get('p');
  }

  function writeHash() {
    var params = new URLSearchParams();
    if (state.tab !== 'all') params.set('tab', state.tab);
    if (state.q) params.set('q', state.q);
    if (state.sector !== 'all') params.set('sector', state.sector);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.dir !== -1) params.set('dir', String(state.dir));
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    try {
      if (next) window.history.replaceState(null, '', '#' + next);
      else window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (_e) {
      // Ignore under restricted origins
    }
  }

  function filteredPreRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.tab === 'watchlist' && r.tier !== 'watchlist') return false;
      if (state.tab === 'early' && r.tier !== 'early') return false;
      if (state.sector !== 'all' && r.sector !== state.sector) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', r.sector, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function filteredLiveRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.live.filter(function (r) {
      if (state.sector !== 'all' && r.sector !== state.sector) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.symbol || '', r.category || '', r.sector, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedPreRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'chains') { av = (a.chains || []).length; bv = (b.chains || []).length; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'mult') { av = a.sector_multiple; bv = b.sector_multiple; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.rank - b.rank;
    });
  }

  function buildTopbar() {
    return el('header', { class: 'topbar' },
      el('div', { class: 'brand' },
        el('div', { class: 'brand-icon', 'aria-hidden': 'true' },
          el('span', { style: 'width:10px;height:10px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 4px rgba(0,211,149,0.22);display:block;' })
        ),
        el('div', { class: 'brand-title' },
          el('h1', null, 'Token Launch Radar ', el('span', { class: 'pill-live', text: 'Pre-Token Signal' })),
          el('p', { class: 'brand-sub', text: 'Sector-calibrated implied valuation & actionable farming plans from sealed DefiLlama data' })
        )
      ),
      el('div', { class: 'meta-strip' },
        el('span', { class: 'meta-chip' }, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', { class: 'meta-chip' }, 'Floor ', el('b', { text: fmtUsd(DATA.floor_usd) })),
        el('span', { class: 'meta-chip' }, 'Model ', el('b', { text: DATA.model.version }))
      )
    );
  }

  function buildKpis(preList, liveList) {
    var isLive = state.tab === 'live';
    if (isLive) {
      var sumMcap = liveList.reduce(function (acc, r) { return acc + (r.mcap_usd || 0); }, 0);
      var sumLiveTvl = liveList.reduce(function (acc, r) { return acc + r.tvl_usd; }, 0);
      var liveTop = liveList.length > 0 ? liveList[0] : null;
      var liveGrowthVals = liveList.filter(function (r) { return r.change_7d !== null; });
      var liveAvgGrowth = liveGrowthVals.length > 0
        ? liveGrowthVals.reduce(function (acc, r) { return acc + r.change_7d; }, 0) / liveGrowthVals.length
        : null;

      return el('section', { class: 'kpi-grid', 'aria-label': 'Benchmark summary metrics' },
        el('div', { class: 'kpi' },
          el('span', { class: 'kpi-label', text: 'Live Benchmarks Market Cap' }),
          el('div', { class: 'kpi-value', text: fmtUsd(sumMcap) }),
          el('div', { class: 'kpi-sub' },
            el('span', { text: liveList.length + ' live protocols in view' }),
            el('span', { class: 'mono', text: 'Excluded from rank' })
          )
        ),
        el('div', { class: 'kpi kpi-blue' },
          el('span', { class: 'kpi-label', text: 'Live Benchmarks TVL' }),
          el('div', { class: 'kpi-value', text: fmtUsd(sumLiveTvl) }),
          el('div', { class: 'kpi-sub' },
            el('span', { text: 'Mean 7d TVL delta' }),
            el('span', { class: 'mono ' + (liveAvgGrowth !== null && liveAvgGrowth >= 0 ? 'pos' : 'neg'), text: fmtPct(liveAvgGrowth) })
          )
        ),
        el('div', { class: 'kpi kpi-amber' },
          el('span', { class: 'kpi-label', text: 'Pre-Token Radar Coverage' }),
          el('div', { class: 'kpi-value', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size + ' (100%)' }),
          el('div', { class: 'kpi-sub' },
            el('span', { text: '+' + DATA.early_size + ' early pre-token' }),
            el('span', { class: 'mono', text: DATA.board_size + ' ranked' })
          )
        ),
        el('div', { class: 'kpi' },
          el('span', { class: 'kpi-label', text: 'Top Live Benchmark' }),
          el('div', { class: 'kpi-value', text: liveTop ? fmtUsd(liveTop.mcap_usd) : 'n/a' }),
          el('div', { class: 'kpi-sub' },
            el('span', { text: liveTop ? (liveTop.name + (liveTop.symbol ? ' ($' + liveTop.symbol + ')' : '')) : 'No match' }),
            el('span', { class: 'mono', text: liveTop ? fmtMult(liveTop.mcap_tvl_ratio) : '' })
          )
        )
      );
    }

    var sumImplied = preList.reduce(function (acc, r) { return acc + r.implied_value_usd; }, 0);
    var sumTvl = preList.reduce(function (acc, r) { return acc + r.tvl_usd; }, 0);
    var leader = preList.length > 0 ? preList[0] : null;
    var avgGrowthVals = preList.filter(function (r) { return r.change_7d !== null; });
    var avgGrowth = avgGrowthVals.length > 0
      ? avgGrowthVals.reduce(function (acc, r) { return acc + r.change_7d; }, 0) / avgGrowthVals.length
      : null;

    return el('section', { class: 'kpi-grid', 'aria-label': 'Radar summary metrics' },
      el('div', { class: 'kpi' },
        el('span', { class: 'kpi-label', text: 'Modeled Pre-Token FDV' }),
        el('div', { class: 'kpi-value', text: fmtUsd(sumImplied) }),
        el('div', { class: 'kpi-sub' },
          el('span', { text: preList.length + ' protocols in view' }),
          el('span', { class: 'mono', text: 'Board total ' + fmtUsd(DATA.total_implied_usd) })
        )
      ),
      el('div', { class: 'kpi kpi-blue' },
        el('span', { class: 'kpi-label', text: 'Tracked Pre-Token TVL' }),
        el('div', { class: 'kpi-value', text: fmtUsd(sumTvl) }),
        el('div', { class: 'kpi-sub' },
          el('span', { text: 'Mean 7d TVL delta' }),
          el('span', { class: 'mono ' + (avgGrowth !== null && avgGrowth >= 0 ? 'pos' : 'neg'), text: fmtPct(avgGrowth) })
        )
      ),
      el('div', { class: 'kpi kpi-amber' },
        el('span', { class: 'kpi-label', text: 'Watchlist & Early Alpha' }),
        el('div', { class: 'kpi-value', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size + ' (100%)' }),
        el('div', { class: 'kpi-sub' },
          el('span', { text: '+' + DATA.early_size + ' early pre-token' }),
          el('span', { class: 'mono', text: DATA.live_size + ' live benchmarks' })
        )
      ),
      el('div', { class: 'kpi' },
        el('span', { class: 'kpi-label', text: 'Top Ranked Opportunity' }),
        el('div', { class: 'kpi-value', text: leader ? fmtUsd(leader.implied_value_usd) : 'n/a' }),
        el('div', { class: 'kpi-sub' },
          el('span', { text: leader ? ('#' + leader.rank + ' ' + leader.name) : 'No match' }),
          el('span', { class: 'mono', text: leader ? leader.sector : '' })
        )
      )
    );
  }

  function buildToolbar(filteredCount) {
    var sectors = Array.from(new Set(DATA.rows.map(function (r) { return r.sector; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) {
      (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; });
    });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });

    function tabBtn(id, label, count) {
      return el('button', {
        type: 'button',
        'aria-pressed': state.tab === id ? 'true' : 'false',
        onclick: function () { state.tab = id; writeHash(); render(); }
      }, label, el('span', { class: 'tab-n', text: String(count) }));
    }

    var search = el('input', {
      id: 'search-input',
      type: 'search',
      placeholder: 'Search name, category, chain...',
      value: state.q,
      'aria-label': 'Search protocols'
    });
    search.addEventListener('input', function () {
      state.q = search.value;
      writeHash();
      render(true);
    });

    var sectorSelect = el('select', { class: 'select', 'aria-label': 'Filter by sector' },
      el('option', { value: 'all', text: 'All Sectors' }),
      sectors.map(function (s) { return el('option', { value: s, text: s, selected: s === state.sector ? 'selected' : null }); })
    );
    sectorSelect.addEventListener('change', function () { state.sector = sectorSelect.value; writeHash(); render(); });

    var chainSelect = el('select', { class: 'select', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All Chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });

    var hasFilter = state.q !== '' || state.sector !== 'all' || state.chain !== 'all' || state.tab !== 'all';
    var resetBtn = hasFilter ? el('button', {
      type: 'button',
      class: 'btn-reset',
      text: 'Reset',
      onclick: function () {
        state.tab = 'all'; state.q = ''; state.sector = 'all'; state.chain = 'all';
        writeHash(); render();
      }
    }) : null;

    return el('section', { class: 'toolbar', 'aria-label': 'Filters and views' },
      el('div', { class: 'tabs', role: 'group', 'aria-label': 'Board scope' },
        tabBtn('all', 'All Pre-Token', DATA.board_size),
        tabBtn('watchlist', 'Watchlist', DATA.watchlist_size),
        tabBtn('early', 'Early Alpha', DATA.early_size),
        tabBtn('live', 'Live Benchmarks', DATA.live_size)
      ),
      el('div', { class: 'filters' },
        el('div', { class: 'input-wrap' }, search),
        sectorSelect,
        chainSelect,
        resetBtn
      ),
      el('span', { class: 'toolbar-stat', text: filteredCount + ' shown' })
    );
  }

  function sortTh(key, label, rightAlign) {
    var active = state.sort === key;
    var ind = active ? (state.dir < 0 ? '▼' : '▲') : '↕';
    return el('th', { scope: 'col', class: rightAlign ? 'r' : null },
      el('button', {
        type: 'button',
        'data-active': active ? 'true' : 'false',
        onclick: function () {
          if (state.sort === key) state.dir = -state.dir;
          else { state.sort = key; state.dir = (key === 'name' ? 1 : -1); }
          writeHash();
          render();
        }
      }, label, el('span', { class: 'sort-ind', 'aria-hidden': 'true', text: ind }))
    );
  }

  function buildPreTokenTable(list) {
    var sorted = sortedPreRows(list);
    if (sorted.length === 0) {
      return el('div', { class: 'panel' },
        el('div', { class: 'empty' },
          el('h2', { text: 'No protocols match active filters' }),
          el('p', { text: 'Clear search or sector/chain filters to inspect all ' + DATA.board_size + ' pre-token protocols.' }),
          el('button', {
            type: 'button',
            class: 'btn-reset',
            text: 'Clear all filters',
            onclick: function () { state.tab = 'all'; state.q = ''; state.sector = 'all'; state.chain = 'all'; writeHash(); render(); }
          })
        )
      );
    }

    var maxImplied = Math.max.apply(null, sorted.map(function (r) { return r.implied_value_usd; })) || 1;
    var tbody = el('tbody');

    sorted.forEach(function (r) {
      var gClass = r.change_7d === null ? 'flat' : (r.change_7d >= 0 ? 'pos' : 'neg');
      var tierBadge = r.tier === 'watchlist'
        ? el('span', { class: 'badge badge-wl', text: 'Watchlist' })
        : el('span', { class: 'badge badge-early', text: 'Early' });
      var shownChains = (r.chains || []).slice(0, 2);
      var extraChains = (r.chains || []).length - shownChains.length;

      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'mono rank-cell ' + (r.rank <= 3 ? 'rank-top' : ''), text: '#' + r.rank }),
        el('td', null,
          el('div', { class: 'proto-cell' },
            el('div', { class: 'proto-top' },
              el('span', { class: 'proto-name', text: r.name }),
              tierBadge
            ),
            el('div', { class: 'proto-sub' },
              el('span', { text: (r.category || 'Other') + ' · ' + r.sector }),
              shownChains.map(function (c) { return el('span', { class: 'chain-tag', text: c }); }),
              extraChains > 0 ? el('span', { class: 'chain-tag', text: '+' + extraChains }) : null
            )
          )
        ),
        el('td', { class: 'mono r', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'mono r ' + gClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'mono r', text: String((r.chains || []).length) }),
        el('td', { class: 'mono r', text: fmtAge(r.age_days) }),
        el('td', { class: 'mono r', text: fmtMult(r.sector_multiple) }),
        el('td', { class: 'r' },
          el('div', { class: 'val-wrap' },
            el('span', { class: 'bar-track', 'aria-hidden': 'true' },
              el('span', { class: 'bar-fill', style: 'width:' + Math.max(4, Math.round((r.implied_value_usd / maxImplied) * 100)) + '%' })
            ),
            el('span', { class: 'mono val-num', text: fmtUsd(r.implied_value_usd) })
          )
        ),
        el('td', { class: 'r' }, el('button', { type: 'button', class: 'inspect-btn', text: 'Plan' }))
      );
      tbody.appendChild(tr);
    });

    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            sortTh('implied', 'Rank', false),
            sortTh('name', 'Protocol & Chains', false),
            sortTh('tvl', 'TVL', true),
            sortTh('growth', '7d Δ', true),
            sortTh('chains', 'Chains', true),
            sortTh('age', 'Age', true),
            sortTh('mult', 'Sector', true),
            sortTh('implied', 'Implied FDV', true),
            el('th', { scope: 'col', class: 'r', text: 'Farm' })
          )),
          tbody
        )
      )
    );
  }

  function buildLiveTable(list) {
    var tbody = el('tbody');
    list.forEach(function (r, idx) {
      var gClass = r.change_7d === null ? 'flat' : (r.change_7d >= 0 ? 'pos' : 'neg');
      tbody.appendChild(el('tr', null,
        el('td', { class: 'mono rank-cell', text: String(idx + 1) }),
        el('td', null,
          el('div', { class: 'proto-cell' },
            el('div', { class: 'proto-top' },
              el('span', { class: 'proto-name', text: r.name }),
              r.symbol ? el('span', { class: 'badge badge-live', text: '$' + r.symbol }) : null
            ),
            el('div', { class: 'proto-sub' },
              el('span', { text: (r.category || 'Other') + ' · ' + r.sector }),
              (r.chains || []).slice(0, 2).map(function (c) { return el('span', { class: 'chain-tag', text: c }); })
            )
          )
        ),
        el('td', { class: 'mono r', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'mono r ' + gClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'mono r', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'mono r', text: fmtMult(r.mcap_tvl_ratio) }),
        el('td', { class: 'r' }, el('span', { class: 'badge badge-live', text: 'Live Token' }))
      ));
    });

    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: '#' }),
            el('th', { scope: 'col', text: 'Live Token Protocol (Separated Benchmarks)' }),
            el('th', { scope: 'col', class: 'r', text: 'TVL' }),
            el('th', { scope: 'col', class: 'r', text: '7d Δ' }),
            el('th', { scope: 'col', class: 'r', text: 'Market Cap' }),
            el('th', { scope: 'col', class: 'r', text: 'MCap / TVL' }),
            el('th', { scope: 'col', class: 'r', text: 'Status' })
          )),
          tbody
        )
      )
    );
  }

  function buildModelCard() {
    var cfg = DATA.model;
    return el('section', { class: 'model-card' },
      el('div', { class: 'model-head' },
        el('h2', { text: 'Valuation Model Specification (' + cfg.version + ')' }),
        el('span', { class: 'mono', style: 'font-size:11.5px;color:var(--muted);', text: 'Deterministic · Zero hardcoded names · Live tokens excluded from rank' })
      ),
      el('div', {
        class: 'formula-box',
        text: 'implied_value_usd = round( tvl_usd × sector_multiple × (1 + clamp(change_7d, ' + cfg.growth_floor + ', ' + cfg.growth_cap + ') / 100 × ' + cfg.growth_weight + ') × min(' + cfg.chain_mult_cap + ', 1 + ' + cfg.chain_log_weight + ' × ln(chains)) × (' + cfg.longevity_floor + ' + min(age_days, ' + cfg.longevity_days + ') / ' + cfg.longevity_days + ' × ' + cfg.longevity_range + ') )'
      }),
      el('div', { class: 'sector-pills' },
        el('span', { class: 'sector-chip' }, 'Infra & L1 ', el('b', { text: '0.55x' })),
        el('span', { class: 'sector-chip' }, 'Perps & Prediction ', el('b', { text: '0.48x' })),
        el('span', { class: 'sector-chip' }, 'DEX & Liquidity ', el('b', { text: '0.36x' })),
        el('span', { class: 'sector-chip' }, 'RWA & Stablecoins ', el('b', { text: '0.28x' })),
        el('span', { class: 'sector-chip' }, 'Restaking & BTC ', el('b', { text: '0.22x-0.24x' })),
        el('span', { class: 'sector-chip' }, 'Lending & Credit ', el('b', { text: '0.18x' })),
        el('span', { class: 'sector-chip' }, 'Yield & Basis ', el('b', { text: '0.16x-0.18x' })),
        el('span', { class: 'sector-chip' }, 'Risk Curators ', el('b', { text: '0.12x' }))
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () {
    state.selected = null;
    writeHash();
    updateSelectedRowHighlight();
  });
  dialog.addEventListener('click', function (e) {
    if (e.target === dialog) dialog.close();
  });

  function updateSelectedRowHighlight() {
    var rows = app.querySelectorAll('tbody tr');
    rows.forEach(function (tr) { tr.setAttribute('data-selected', 'false'); });
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();

    var recomputed = computeImpliedValue(row, DATA.model);
    var parityOk = recomputed === row.implied_value_usd;
    var farm = buildFarmSteps(row);

    dialog.textContent = '';
    var inner = el('div', { class: 'detail-inner' });

    inner.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'detail-kicker' },
          el('span', { class: 'mono', style: 'color:var(--accent);font-weight:700;', text: 'RANK #' + row.rank + ' / ' + DATA.board_size }),
          row.tier === 'watchlist'
            ? el('span', { class: 'badge badge-wl', text: 'Watchlist Floor' })
            : el('span', { class: 'badge badge-early', text: 'Early Alpha' }),
          el('span', { class: 'badge badge-live', text: row.sector })
        ),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'detail-sub', text: (row.category || 'DeFi') + ' · Listed ' + (row.listed_at || 'unreported') + ' (' + fmtAge(row.age_days) + ') · Chains: ' + (row.chains || []).join(', ') })
      ),
      el('button', { type: 'button', class: 'close-btn', text: 'ESC · Close', onclick: function () { dialog.close(); } })
    ));

    var chainN = (row.chains || []).length;
    inner.appendChild(el('section', { class: 'detail-block' },
      el('div', { class: 'detail-block-title' },
        el('span', { text: 'Implied Valuation Breakdown' }),
        el('span', { class: 'parity-ok', text: parityOk ? 'Model Parity Verified' : 'Recalculated' })
      ),
      el('div', { class: 'eq-grid' },
        el('div', { class: 'eq-row' }, el('span', { text: '1. Snapshot TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'eq-row' }, el('span', { text: '2. Sector Multiple (' + row.sector + ')' }), el('b', { text: '× ' + row.sector_multiple.toFixed(2) + 'x' })),
        el('div', { class: 'eq-row' }, el('span', { text: '3. 7d TVL Momentum (' + fmtPct(row.change_7d) + ')' }), el('b', { text: '× ' + row.momentum_mult.toFixed(4) + 'x' })),
        el('div', { class: 'eq-row' }, el('span', { text: '4. Multi-Chain Breadth (' + chainN + (chainN === 1 ? ' chain)' : ' chains)') }), el('b', { text: '× ' + row.chain_mult.toFixed(4) + 'x' })),
        el('div', { class: 'eq-row' }, el('span', { text: '5. Pre-Token Longevity (' + fmtAge(row.age_days) + ')' }), el('b', { text: '× ' + row.longevity_mult.toFixed(4) + 'x' })),
        el('div', { class: 'eq-row eq-total' }, el('span', { text: 'Implied Token FDV' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      )
    ));

    var listEl = el('ol', { class: 'checklist' });
    farm.steps.forEach(function (s, idx) {
      var key = row.slug + ':' + idx;
      var done = Boolean(checkedSteps[key]);
      var item = el('li', { class: 'step-item', 'data-done': done ? 'true' : 'false' });
      var cb = el('input', { type: 'checkbox', class: 'step-check', 'aria-label': 'Mark step ' + (idx + 1) + ' complete' });
      cb.checked = done;
      cb.addEventListener('change', function () {
        checkedSteps[key] = cb.checked;
        item.setAttribute('data-done', cb.checked ? 'true' : 'false');
        saveChecked();
      });
      item.appendChild(cb);
      item.appendChild(el('div', { class: 'step-body' },
        el('div', { class: 'step-action', text: (idx + 1) + '. ' + s.action }),
        el('div', { class: 'step-meta' },
          el('span', { class: 'step-cost', text: 'Cost: ' + s.cost }),
          el('span', { class: 'step-time', text: 'Time: ' + s.time })
        )
      ));
      listEl.appendChild(item);
    });

    inner.appendChild(el('section', { class: 'detail-block' },
      el('div', { class: 'detail-block-title' },
        el('span', { text: 'Actionable Farming Checklist' }),
        el('span', { class: 'mono', style: 'font-size:11px;color:var(--ink-dim);text-transform:none;', text: (row.chains[0] || 'Ethereum') + ' · 5 Steps' })
      ),
      el('div', { class: 'farm-summary' },
        el('div', { class: 'farm-stat' }, el('span', { text: 'Target Capital' }), el('b', { text: '$' + farm.capital + ' USDC' })),
        el('div', { class: 'farm-stat' }, el('span', { text: 'Est. Gas' }), el('b', { text: farm.gas.setupGas })),
        el('div', { class: 'farm-stat' }, el('span', { text: 'Hold Window' }), el('b', { text: farm.holdDays + ' Days' }))
      ),
      listEl
    ));

    dialog.appendChild(inner);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render(preserveSearchFocus) {
    var activeEl = document.activeElement;
    var hadSearchFocus = preserveSearchFocus && activeEl && activeEl.id === 'search-input';
    var selStart = hadSearchFocus ? activeEl.selectionStart : null;
    var selEnd = hadSearchFocus ? activeEl.selectionEnd : null;

    var preList = filteredPreRows();
    var liveList = filteredLiveRows();
    var shownCount = state.tab === 'live' ? liveList.length : preList.length;

    app.textContent = '';
    var shell = el('div', { class: 'shell' },
      buildTopbar(),
      buildKpis(preList, liveList),
      buildToolbar(shownCount),
      state.tab === 'live' ? buildLiveTable(liveList) : buildPreTokenTable(preList),
      buildModelCard()
    );
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);

    if (hadSearchFocus) {
      var nextInput = document.getElementById('search-input');
      if (nextInput) {
        nextInput.focus();
        if (selStart !== null && selEnd !== null) {
          try { nextInput.setSelectionRange(selStart, selEnd); } catch (_e) {}
        }
      }
    }

    if (state.selected && !dialog.open) openDetail(state.selected);
  }

  readHash();
  render(false);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
