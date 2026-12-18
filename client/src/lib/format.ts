export const number = (value: number) => new Intl.NumberFormat().format(value);
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
export const date = (value: string) => dateFormatter.format(new Date(value));
export const basename = (path: string) => path.split('/').at(-1) ?? path;
export function bytes(value: number) {
  if (value < 1024) return `${value} B`;
  return value < 1048576
    ? `${(value / 1024).toFixed(1)} KiB`
    : `${(value / 1048576).toFixed(1)} MiB`;
}
export function humanize(value: string) {
  const words = value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
