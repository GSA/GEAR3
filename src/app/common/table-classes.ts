export type TwoDimArray<T> = T[][];

export interface Column {
  header: string,
  field: string,
  isSortable?: boolean,
  showColumn?: boolean,
  hideFromPicker?: boolean,
  class?: string,
  style?: { [key: string]: string },
  formatter?: Function,
  titleTooltip?: string,
  isKeyField?: boolean
}

export interface ExportColumn {
  title: string;
  dataKey: string;
}

export interface FilterButton {
  buttonText: string,
  filters: FilterOption[]
}

export interface FilterOption {
  field: string,
  value: any,
  matchMode?: string
}

export interface ColumnFilter {
  field: string;
  value: any;
  matchMode: string;
}