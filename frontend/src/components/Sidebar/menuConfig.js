// =========================================================================
// Rain Drop ERP - Navigation Menu Configuration
// Exact Sidebar Hierarchy matching the system & video layout
// =========================================================================

export const navigationMenu = [
  {
    title: 'Main Navigation',
    items: [
      { label: 'Dashboard', link: '/dashboard', icon: 'ti ti-layout-dashboard' },
      { label: 'Merchandiser Hub', link: '/merchandiser', icon: 'ti ti-checklist' },
      { label: 'Orders', link: '/orders', icon: 'ti ti-shopping-bag' },
      {
        label: 'Procurement',
        icon: 'ti ti-shopping-cart',
        open: false,
        submenu: [
          { label: 'Purchase Orders', link: '/procurement-pos' },
          { label: 'Goods Receipt (GRN)', link: '/goods-inward' },
          { label: 'Quality Check (QC)', link: '/quality-batches' },
          { label: 'Stock Pool', link: '/stock-pool' },
          { label: 'Rejected Stock Pool', link: '/rejected-stock' }
        ]
      },
      {
        label: 'Processing (Dye/Print)',
        icon: 'ti ti-building-factory-2',
        open: true,
        submenu: [
          { label: 'Purchase Orders', link: '/process-po' },
          { label: 'Challans', link: '/process-challan' },
          { label: 'Record Inward (GRN)', link: '/process-return' },
          { label: 'QC & Lot Division', link: '/process-qc' }
        ]
      },
      {
        label: 'Cutting & Consumption',
        icon: 'ti ti-scissors',
        open: false,
        submenu: [
          { label: 'Cutting PO (P1)', link: '/cutting-orders' },
          { label: 'Checklist Gate', link: '/cutting-checklist' },
          { label: 'Cutting Sheet', link: '/cutting-sheet' },
          { label: 'Consumption & Stock', link: '/cutting-consumption' }
        ]
      },
      {
        label: 'Stitching (Module 5)',
        icon: 'ti ti-needle-thread',
        open: false,
        submenu: [
          { label: 'Cutting Challans', link: '/stitching-cutting' },
          { label: 'Stitching Supervisor', link: '/stitching-supervisor' },
          { label: 'Finishing Supervisor', link: '/stitching-finishing' },
          { label: 'All Challans', link: '/stitching-all' }
        ]
      },
      {
        label: 'Masters',
        icon: 'ti ti-database',
        open: false,
        submenu: [
          { label: 'Customer', link: '/customers' },
          { label: 'Article', link: '/articles' },
          { label: 'Color', link: '/colors' },
          { label: 'Size Series', link: '/sizes' },
          { label: 'Accessories', link: '/accessories' },
          { label: 'Fabrics', link: '/fabrics' },
          { label: 'Vendors', link: '/vendors' },
          { label: 'Transporters', link: '/transporters' },
          { label: 'Thread Master', link: '/thread-master' },
          { label: 'Layer Man', link: '/layer-men' },
          { label: 'Worker', link: '/workers' }
        ]
      },
      {
        label: 'Activity Log',
        link: '/activity-log',
        icon: 'ti ti-history'
      }
    ]
  }
];
