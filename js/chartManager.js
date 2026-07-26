const instances = new Map();

const palette = [
  '#0f766e',
  '#2563eb',
  '#f59e0b',
  '#ef4444',
  '#7c3aed',
  '#0ea5e9',
  '#22c55e',
  '#f97316',
  '#14b8a6',
  '#a855f7',
  '#ec4899',
  '#84cc16'
];

function getChartClass() {
  if (!window.Chart) {
    throw new Error('Chart.js is not available.');
  }
  return window.Chart;
}

function makeGradient(ctx, color) {
  const gradient = ctx.createLinearGradient(0, 0, 0, 320);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, `${color}20`);
  return gradient;
}

function themeConfig(type, labels, values, options = {}) {
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 420 },
    plugins: {
      legend: {
        display: options.legend ?? type === 'doughnut',
        position: 'bottom',
        labels: {
          usePointStyle: true,
          boxWidth: 10,
          color: '#334155',
          padding: 18
        }
      },
      tooltip: {
        backgroundColor: 'rgba(15, 23, 42, 0.92)',
        titleColor: '#fff',
        bodyColor: '#e2e8f0',
        padding: 12,
        cornerRadius: 12
      }
    },
    scales: options.scales || {}
  };

  if (type === 'line' || type === 'bar') {
    chartOptions.scales = {
      x: {
        grid: { display: false },
        ticks: { color: '#64748b' }
      },
      y: {
        beginAtZero: true,
        grid: { color: 'rgba(148, 163, 184, 0.18)' },
        ticks: { color: '#64748b' }
      }
    };
  }

  return chartOptions;
}

export function destroyChart(target) {
  const chart = instances.get(target);
  if (chart) {
    chart.destroy();
    instances.delete(target);
  }
}

export function destroyAllCharts() {
  instances.forEach((chart) => chart.destroy());
  instances.clear();
}

export function renderChart(target, spec) {
  const Chart = getChartClass();
  const canvas = typeof target === 'string' ? document.getElementById(target) : target;
  if (!canvas) return null;

  destroyChart(target);
  const context = canvas.getContext('2d');
  const isPie = spec.type === 'pie';
  const isDoughnut = spec.type === 'doughnut';
  const isPielike = isPie || isDoughnut;
  const datasets = (spec.datasets || [{
    label: spec.label || '',
    data: spec.data || [],
    borderColor: isPielike ? '#ffffff' : palette[0],
    backgroundColor: isPielike
      ? (spec.data || []).map((_, index) => palette[index % palette.length])
      : makeGradient(context, spec.color || palette[0]),
    borderWidth: isPielike ? 2 : (spec.type === 'line' ? 3 : 1),
    borderRadius: isPielike ? 0 : 10,
    fill: spec.type === 'line',
    hoverOffset: isPielike ? 8 : 0
  }]).map((dataset, index) => ({
    ...dataset,
    tension: dataset.tension ?? 0.35,
    pointRadius: dataset.pointRadius ?? (spec.type === 'line' ? 3 : 0),
    pointHoverRadius: dataset.pointHoverRadius ?? 5,
    backgroundColor: dataset.backgroundColor || (isPielike
      ? (dataset.data || []).map((_, itemIndex) => palette[itemIndex % palette.length])
      : makeGradient(context, palette[index % palette.length])),
    borderColor: dataset.borderColor || (isPielike ? '#ffffff' : palette[index % palette.length]),
    borderWidth: dataset.borderWidth ?? (isPielike ? 2 : undefined),
    hoverOffset: dataset.hoverOffset ?? (isPielike ? 8 : 0)
  }));

  const baseOptions = themeConfig(spec.type, spec.labels || [], spec.data || [], spec.options || {});
  const finalOptions = {
    ...baseOptions,
    ...spec.options
  };
  if (baseOptions.plugins || spec.options?.plugins) {
    finalOptions.plugins = {
      ...(baseOptions.plugins || {}),
      ...(spec.options?.plugins || {})
    };
  }
  if (isPielike) {
    finalOptions.plugins = {
      ...finalOptions.plugins,
      tooltip: {
        ...finalOptions.plugins?.tooltip,
        callbacks: {
          label: (ctx) => {
            const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
            const pct = total ? Math.round((ctx.parsed / total) * 100) : 0;
            return ` ${ctx.label}: ${ctx.formattedValue} (${pct}%)`;
          }
        }
      }
    };
    finalOptions.layout = { padding: 8 };
  }
  if (baseOptions.scales || spec.options?.scales) {
    finalOptions.scales = {
      ...(baseOptions.scales || {}),
      ...(spec.options?.scales || {})
    };
  }

  const chart = new Chart(context, {
    type: spec.type,
    data: {
      labels: spec.labels || [],
      datasets
    },
    options: finalOptions
  });

  instances.set(target, chart);
  return chart;
}

export function renderCharts(specMap) {
  return Object.entries(specMap).map(([target, spec]) => renderChart(target, spec));
}

export function chartColors(index = 0) {
  return palette[index % palette.length];
}
