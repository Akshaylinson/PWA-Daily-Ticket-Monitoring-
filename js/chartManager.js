const instances = new Map();

const palette = [
  '#0f766e',
  '#14b8a6',
  '#2563eb',
  '#7c3aed',
  '#f59e0b',
  '#ef4444',
  '#22c55e',
  '#0ea5e9'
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
  const isDoughnut = spec.type === 'doughnut';
  const datasets = (spec.datasets || [{
    label: spec.label || '',
    data: spec.data || [],
    borderColor: palette[0],
    backgroundColor: isDoughnut
      ? (spec.data || []).map((_, index) => palette[index % palette.length])
      : makeGradient(context, spec.color || palette[0]),
    borderWidth: spec.type === 'line' ? 3 : 1,
    borderRadius: 10,
    fill: spec.type === 'line'
  }]).map((dataset, index) => ({
    ...dataset,
    tension: dataset.tension ?? 0.35,
    pointRadius: dataset.pointRadius ?? (spec.type === 'line' ? 3 : 0),
    pointHoverRadius: dataset.pointHoverRadius ?? 5,
    backgroundColor: dataset.backgroundColor || (isDoughnut
      ? (dataset.data || []).map((_, itemIndex) => palette[itemIndex % palette.length])
      : makeGradient(context, palette[index % palette.length])),
    borderColor: dataset.borderColor || palette[index % palette.length]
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
