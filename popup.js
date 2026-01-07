// Compatibilidade Firefox/Chrome
const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

// Dados padrão
const DEFAULT_WATCHLIST = [
  { symbol: 'bitcoin', type: 'crypto', name: 'Bitcoin', displaySymbol: 'BTC' },
  { symbol: 'ethereum', type: 'crypto', name: 'Ethereum', displaySymbol: 'ETH' },
  { symbol: 'PETR4.SA', type: 'stock', name: 'Petrobras', displaySymbol: 'PETR4' }
];

// Carregar watchlist do storage
async function loadWatchlist() {
  const result = await browserAPI.storage.local.get(['watchlist']);
  return result.watchlist || DEFAULT_WATCHLIST;
}

// Salvar watchlist no storage
async function saveWatchlist(watchlist) {
  await browserAPI.storage.local.set({ watchlist });
}

// Buscar preço de cripto
async function fetchCryptoPrice(symbol) {
  try {
    // Adicionar delay para evitar rate limit
    await new Promise(resolve => setTimeout(resolve, 300));
    
    const response = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${symbol}&vs_currencies=usd&include_24hr_change=true`,
      {
        headers: {
          'Accept': 'application/json'
        }
      }
    );
    
    if (response.status === 429) {
      console.warn('Rate limit atingido, aguardando...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      return fetchCryptoPrice(symbol); // Tentar novamente
    }
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    const data = await response.json();
    const coinData = data[symbol];
    
    if (!coinData) {
      throw new Error('Criptomoeda não encontrada');
    }
    
    return {
      price: coinData.usd,
      change: coinData.usd_24h_change
    };
  } catch (error) {
    console.error('Erro ao buscar preço da crypto:', error);
    return null;
  }
}

// Buscar preço de ação (Yahoo Finance)
async function fetchStockPrice(symbol) {
  try {
    // Adicionar .SA para ações brasileiras se necessário
    let tickerSymbol = symbol;
    if (symbol.match(/^[A-Z]{4}\d{1,2}$/i)) {
      // Formato brasileiro (ex: PETR4, VALE3)
      tickerSymbol = `${symbol}.SA`;
    }
    
    const response = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${tickerSymbol}?interval=1d&range=1d`
    );
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    const data = await response.json();
    
    if (!data.chart || !data.chart.result || data.chart.result.length === 0) {
      throw new Error('Ação não encontrada');
    }
    
    const quote = data.chart.result[0];
    const meta = quote.meta;
    const currentPrice = meta.regularMarketPrice;
    const previousClose = meta.chartPreviousClose || meta.previousClose;
    
    if (!currentPrice || !previousClose) {
      throw new Error('Dados incompletos');
    }
    
    const change = ((currentPrice - previousClose) / previousClose) * 100;
    
    return {
      price: currentPrice,
      change: change
    };
  } catch (error) {
    console.error('Erro ao buscar preço da ação:', error);
    return null;
  }
}

// Renderizar item da watchlist
function renderAssetCard(asset, priceData) {
  const card = document.createElement('div');
  card.className = 'asset-card';
  
  const isPositive = priceData && priceData.change >= 0;
  const changeClass = isPositive ? 'positive' : 'negative';
  const trendIcon = isPositive ? '↗' : '↘';
  
  card.innerHTML = `
    <div class="asset-header">
      <div class="asset-info">
        <span class="asset-symbol">${asset.displaySymbol || asset.symbol.toUpperCase()}</span>
        <span class="asset-badge">${asset.type === 'crypto' ? 'crypto' : 'ação'}</span>
      </div>
      <button class="remove-btn" data-symbol="${asset.symbol}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"/>
          <line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
    <div class="asset-details">
      <div class="asset-price">
        ${priceData ? formatPrice(priceData.price) : '...'}
      </div>
      ${priceData ? `
        <div class="asset-change ${changeClass}">
          <span>${trendIcon}</span>
          <span>${formatChange(priceData.change)}</span>
        </div>
      ` : ''}
    </div>
  `;
  
  return card;
}

// Formatar preço
function formatPrice(price) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: price < 1 ? 6 : 2
  }).format(price);
}

// Formatar mudança percentual
function formatChange(change) {
  const sign = change >= 0 ? '+' : '';
  return `${sign}${change.toFixed(2)}%`;
}

// Atualizar lista
async function updateWatchlist() {
  const watchlistEl = document.getElementById('watchlist');
  const loadingEl = document.getElementById('loading');
  const watchlist = await loadWatchlist();
  
  if (watchlist.length === 0) {
    watchlistEl.innerHTML = `
      <div class="empty-state">
        <p>📊 Nenhum ativo adicionado</p>
        <p>Adicione símbolos para começar!</p>
      </div>
    `;
    return;
  }
  
  loadingEl.classList.remove('hidden');
  watchlistEl.innerHTML = '';
  
  for (const asset of watchlist) {
    const card = renderAssetCard(asset, null);
    watchlistEl.appendChild(card);
    
    // Buscar preço
    let priceData;
    if (asset.type === 'crypto') {
      priceData = await fetchCryptoPrice(asset.symbol);
    } else {
      priceData = await fetchStockPrice(asset.symbol);
    }
    
    // Atualizar card com preço
    const updatedCard = renderAssetCard(asset, priceData);
    card.replaceWith(updatedCard);
  }
  
  loadingEl.classList.add('hidden');
  updateTimestamp();
  
  // Adicionar event listeners para botões de remover
  document.querySelectorAll('.remove-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const symbol = e.currentTarget.dataset.symbol;
      await removeFromWatchlist(symbol);
    });
  });
}

// Adicionar à watchlist
async function addToWatchlist(input) {
  const symbol = input.trim();
  if (!symbol) {
    alert('Digite um símbolo válido!');
    return;
  }
  
  const watchlist = await loadWatchlist();
  
  // Normalizar símbolo
  const normalizedSymbol = symbol.toLowerCase();
  
  // Verificar se já existe
  if (watchlist.some(item => item.symbol.toLowerCase() === normalizedSymbol)) {
    alert('Este ativo já está na sua lista!');
    return;
  }
  
  // Detectar tipo (crypto geralmente tem nomes sem pontos, ações têm tickers curtos)
  // Para crypto, vamos tentar alguns símbolos conhecidos
  const cryptoMap = {
    'btc': 'bitcoin',
    'eth': 'ethereum',
    'bnb': 'binancecoin',
    'sol': 'solana',
    'xrp': 'ripple',
    'ada': 'cardano',
    'doge': 'dogecoin',
    'dot': 'polkadot',
    'matic': 'matic-network',
    'avax': 'avalanche-2',
    'link': 'chainlink',
    'usdt': 'tether',
    'usdc': 'usd-coin'
  };
  
  let finalSymbol = normalizedSymbol;
  let isCrypto = false;
  let displaySymbol = symbol.toUpperCase();
  
  // Verificar se é um símbolo crypto conhecido
  if (cryptoMap[normalizedSymbol]) {
    finalSymbol = cryptoMap[normalizedSymbol];
    isCrypto = true;
  } else if (/^[A-Z]{4}\d{1,2}$/i.test(symbol)) {
    // Formato de ação brasileira (ex: PETR4, VALE3)
    isCrypto = false;
    finalSymbol = `${symbol.toUpperCase()}.SA`;
    displaySymbol = symbol.toUpperCase();
  } else if (normalizedSymbol.length <= 5 && !normalizedSymbol.includes('.')) {
    // Provavelmente é uma ação americana
    isCrypto = false;
    finalSymbol = symbol.toUpperCase();
  } else {
    // Assumir que é o ID completo de uma crypto
    isCrypto = true;
  }
  
  const newAsset = {
    symbol: finalSymbol,
    type: isCrypto ? 'crypto' : 'stock',
    name: displaySymbol,
    displaySymbol: displaySymbol
  };
  
  watchlist.push(newAsset);
  await saveWatchlist(watchlist);
  await updateWatchlist();
  
  console.log('Ativo adicionado:', newAsset);
}

// Remover da watchlist
async function removeFromWatchlist(symbol) {
  const watchlist = await loadWatchlist();
  const filtered = watchlist.filter(item => item.symbol !== symbol);
  await saveWatchlist(filtered);
  await updateWatchlist();
}

// Atualizar timestamp
function updateTimestamp() {
  const now = new Date();
  const timeString = now.toLocaleTimeString('pt-BR', { 
    hour: '2-digit', 
    minute: '2-digit'
  });
  document.getElementById('lastUpdate').textContent = timeString;
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
  console.log('Popup carregado!');
  updateWatchlist();
  
  const searchInput = document.getElementById('searchInput');
  const addBtn = document.getElementById('addBtn');
  const refreshBtn = document.getElementById('refreshBtn');
  
  console.log('Elementos encontrados:', { searchInput, addBtn, refreshBtn });
  
  addBtn.addEventListener('click', async () => {
    console.log('Botão ADD clicado!');
    const value = searchInput.value;
    console.log('Valor do input:', value);
    
    if (value.trim()) {
      await addToWatchlist(value);
      searchInput.value = '';
    } else {
      alert('Digite um símbolo!');
    }
  });
  
  searchInput.addEventListener('keypress', async (e) => {
    if (e.key === 'Enter') {
      console.log('Enter pressionado!');
      const value = searchInput.value;
      
      if (value.trim()) {
        await addToWatchlist(value);
        searchInput.value = '';
      }
    }
  });
  
  refreshBtn.addEventListener('click', async () => {
    console.log('Botão REFRESH clicado!');
    refreshBtn.classList.add('spinning');
    await updateWatchlist();
    setTimeout(() => {
      refreshBtn.classList.remove('spinning');
    }, 500);
  });
});
