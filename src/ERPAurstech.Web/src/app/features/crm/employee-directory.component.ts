import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import {
  EmployeeCrmDashboard,
  EmployeeCrmChartPoint,
  EmployeeCrmMetric,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';

@Component({
  selector: 'app-employee-directory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCardModule, MatIconModule],
  templateUrl: './employee-directory.component.html',
  styleUrl: './employee-crm.scss',
})
export class EmployeeDirectoryComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  readonly dashboard = signal<EmployeeCrmDashboard | null>(null);
  readonly dashboardError = signal(false);
  readonly analyticsCharts = computed(() => {
    const analytics = this.dashboard()?.analytics;
    if (!analytics) {
      return [];
    }

    return [
      {
        title: 'Employee Status Distribution',
        description: 'Current employees by status',
        type: 'donut' as const,
        points: analytics.statusDistribution,
      },
      {
        title: 'Monthly Employee Joining Trend',
        description: 'Joinings over the last six months',
        type: 'monthly-bar' as const,
        points: analytics.monthlyJoiningTrend,
      },
      {
        title: 'Employee Attrition',
        description: 'Current inactive and terminated employee totals',
        type: 'pie' as const,
        points: analytics.employeeAttrition,
      },
    ];
  });

  ngOnInit(): void {
    this.loadDashboard();
  }

  metric(key: EmployeeCrmMetric): string {
    const data = this.dashboard();
    return data ? data[key].toLocaleString() : this.dashboardError() ? 'Unavailable' : '—';
  }

  chartWidth(count: number, points: EmployeeCrmChartPoint[]): number {
    const maxCount = Math.max(...points.map(point => point.count), 0);
    return maxCount === 0 ? 0 : (count / maxCount) * 100;
  }

  chartTotal(points: EmployeeCrmChartPoint[]): number {
    return points.reduce((total, point) => total + point.count, 0);
  }

  attritionRate(points: EmployeeCrmChartPoint[]): string {
    const totalEmployees = this.dashboard()?.totalEmployees ?? 0;
    if (totalEmployees === 0) {
      return '—';
    }

    const rate = (this.chartTotal(points) / totalEmployees) * 100;
    return `${rate.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  }

  donutGradient(points: EmployeeCrmChartPoint[]): string {
    const total = this.chartTotal(points);
    if (total === 0) {
      if (points.length === 0) {
        return 'conic-gradient(#e9eef6 0 100%)';
      }

      const slice = 100 / points.length;
      const emptySlices = points.map((_, index) =>
        `${this.chartColor(index)} ${index * slice}% ${(index + 1) * slice}%`,
      );
      return `conic-gradient(${emptySlices.join(', ')})`;
    }

    let stop = 0;
    const segments = points.map((point, index) => {
      const start = stop;
      stop += (point.count / total) * 100;
      return `${this.chartColor(index)} ${start}% ${stop}%`;
    });
    return `conic-gradient(${segments.join(', ')})`;
  }

  chartColor(index: number): string {
    return ['#4f83ee', '#24a879', '#e8794f', '#e7b642', '#8e6cdb'][index % 5];
  }

  monthShortLabel(label: string): string {
    return label.slice(0, 3);
  }

  private loadDashboard(): void {
    this.crm.getDashboard().subscribe({
      next: (data) => {
        this.dashboard.set(data);
        this.dashboardError.set(false);
      },
      error: () => {
        this.dashboard.set(null);
        this.dashboardError.set(true);
      },
    });
  }
}
