const DIVIDEND_DATA = {
  AAPL: {
    price: 238.0,
    annualDividend: 1.00,
    yieldPct: 0.42,
    cagrPct: 5.4,
    frequency: "Quarterly",
    quarters: ["Q1 '25", "Q2 '25", "Q3 '25", "Q4 '25", "Q1 '26", "Q2 '26", "Q3 '26", "Q4 '26"],
    payouts: [0.25, 0.25, 0.25, 0.25, 0.25, 0.26, 0.26, 0.26],
    history: [
      { exDate: "2026-11-06", payDate: "2026-11-12", amount: 0.26, status: "Paid" },
      { exDate: "2026-08-10", payDate: "2026-08-13", amount: 0.26, status: "Paid" },
      { exDate: "2026-05-11", payDate: "2026-05-14", amount: 0.26, status: "Paid" },
      { exDate: "2026-02-09", payDate: "2026-02-12", amount: 0.25, status: "Paid" }
    ]
  },
  MSFT: {
    price: 432.0,
    annualDividend: 3.32,
    yieldPct: 0.77,
    cagrPct: 10.2,
    frequency: "Quarterly",
    quarters: ["Q1 '25", "Q2 '25", "Q3 '25", "Q4 '25", "Q1 '26", "Q2 '26", "Q3 '26", "Q4 '26"],
    payouts: [0.75, 0.75, 0.83, 0.83, 0.83, 0.83, 0.83, 0.91],
    history: [
      { exDate: "2026-11-19", payDate: "2026-12-10", amount: 0.91, status: "Paid" },
      { exDate: "2026-08-20", payDate: "2026-09-10", amount: 0.83, status: "Paid" },
      { exDate: "2026-05-21", payDate: "2026-06-11", amount: 0.83, status: "Paid" },
      { exDate: "2026-02-19", payDate: "2026-03-12", amount: 0.83, status: "Paid" }
    ]
  },
  JNJ: {
    price: 156.0,
    annualDividend: 4.96,
    yieldPct: 3.18,
    cagrPct: 5.8,
    frequency: "Quarterly",
    quarters: ["Q1 '25", "Q2 '25", "Q3 '25", "Q4 '25", "Q1 '26", "Q2 '26", "Q3 '26", "Q4 '26"],
    payouts: [1.19, 1.24, 1.24, 1.24, 1.24, 1.24, 1.24, 1.24],
    history: [
      { exDate: "2026-11-24", payDate: "2026-12-08", amount: 1.24, status: "Paid" },
      { exDate: "2026-08-25", payDate: "2026-09-08", amount: 1.24, status: "Paid" },
      { exDate: "2026-05-26", payDate: "2026-06-09", amount: 1.24, status: "Paid" },
      { exDate: "2026-02-24", payDate: "2026-03-10", amount: 1.24, status: "Paid" }
    ]
  },
  KO: {
    price: 63.5,
    annualDividend: 1.94,
    yieldPct: 3.06,
    cagrPct: 4.5,
    frequency: "Quarterly",
    quarters: ["Q1 '25", "Q2 '25", "Q3 '25", "Q4 '25", "Q1 '26", "Q2 '26", "Q3 '26", "Q4 '26"],
    payouts: [0.485, 0.485, 0.485, 0.485, 0.485, 0.485, 0.485, 0.485],
    history: [
      { exDate: "2026-12-01", payDate: "2026-12-15", amount: 0.485, status: "Scheduled" },
      { exDate: "2026-09-01", payDate: "2026-10-01", amount: 0.485, status: "Paid" },
      { exDate: "2026-06-01", payDate: "2026-07-01", amount: 0.485, status: "Paid" },
      { exDate: "2026-03-02", payDate: "2026-04-01", amount: 0.485, status: "Paid" }
    ]
  }
};

let currentTicker = "AAPL";
let currentView = "history";
let chartInstance = null;

const tickerSelect = document.getElementById("ticker-select");
const tabs = document.querySelectorAll(".div-tab");
const sharesInput = document.getElementById("shares-input");
const dripToggle = document.getElementById("drip-toggle");
const sharesLabel = document.getElementById("shares-label");
const dripLabel = document.getElementById("drip-label");
const chartTitle = document.getElementById("chart-title");

function buildForecastSeries(stock, shares, drip) {
  const years = ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5"];
  const g = stock.cagrPct / 100;
  let currentShares = shares;
  let divPerShare = stock.annualDividend;

  return years.map((label) => {
    const annualIncome = currentShares * divPerShare;
    if (drip && stock.price > 0) {
      const addedShares = annualIncome / stock.price;
      currentShares += addedShares;
    }
    divPerShare = divPerShare * (1 + g);
    return { label, income: Number(annualIncome.toFixed(2)) };
  });
}

function updateKPIs(stock) {
  const shares = Math.max(1, Number(sharesInput.value) || 100);
  const year1Income = (shares * stock.annualDividend).toFixed(2);

  document.getElementById("kpi-annual-div").textContent = `$${stock.annualDividend.toFixed(2)}`;
  document.getElementById("kpi-frequency").textContent = stock.frequency;
  document.getElementById("kpi-yield").textContent = `${stock.yieldPct.toFixed(2)}%`;
  document.getElementById("kpi-cagr").textContent = `${stock.cagrPct.toFixed(1)}%`;
  document.getElementById("kpi-est-income").textContent = `$${Number(year1Income).toLocaleString()}`;
  document.getElementById("kpi-drip-note").textContent =
    currentView === "projection" && dripToggle.checked
      ? `DRIP active (${shares} starting shares)`
      : `Based on ${shares} shares`;
}

function updateTable(stock) {
  const tbody = document.getElementById("dividend-table-body");
  tbody.innerHTML = stock.history
    .map(
      (row) => `
      <tr>
        <td>${row.exDate}</td>
        <td>${row.payDate}</td>
        <td>$${Number(row.amount).toFixed(3)}</td>
        <td><span class="badge-paid">${row.status}</span></td>
      </tr>
    `
    )
    .join("");
}

function renderChart() {
  const stock = DIVIDEND_DATA[currentTicker];
  const ctx = document.getElementById("dividendChart").getContext("2d");

  if (chartInstance) {
    chartInstance.destroy();
  }

  if (currentView === "history") {
    sharesLabel.classList.add("hidden");
    dripLabel.classList.add("hidden");
    chartTitle.textContent = `${currentTicker} Quarterly Dividend per Share ($)`;

    chartInstance = new Chart(ctx, {
      type: "bar",
      data: {
        labels: stock.quarters,
        datasets: [
          {
            label: "Dividend / Share ($)",
            data: stock.payouts,
            backgroundColor: "#0f766e",
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: (v) => `$${v}` }
          }
        }
      }
    });
  } else {
    sharesLabel.classList.remove("hidden");
    dripLabel.classList.remove("hidden");
    chartTitle.textContent = `5-Year Projected Annual Dividend Income (${currentTicker})`;

    const shares = Math.max(1, Number(sharesInput.value) || 100);
    const forecast = buildForecastSeries(stock, shares, dripToggle.checked);

    chartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels: forecast.map((d) => d.label),
        datasets: [
          {
            label: "Projected Annual Income ($)",
            data: forecast.map((d) => d.income),
            borderColor: "#2563eb",
            backgroundColor: "rgba(37, 99, 235, 0.12)",
            fill: true,
            tension: 0.3,
            pointRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: {
            beginAtZero: false,
            ticks: { callback: (v) => `$${v}` }
          }
        }
      }
    });
  }

  updateKPIs(stock);
  updateTable(stock);
}

tickerSelect.addEventListener("change", (e) => {
  currentTicker = e.target.value;
  renderChart();
});

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    currentView = tab.dataset.view;
    renderChart();
  });
});

sharesInput.addEventListener("input", renderChart);
dripToggle.addEventListener("change", renderChart);

renderChart();
