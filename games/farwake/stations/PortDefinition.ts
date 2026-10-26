/** Authored port placement and lift travel, shared by docking and scenery. */
export const portSite = Object.freeze({
  x: 3200,
  z: -4500,
  travelM: 100,
  elevationM: 16,
  assignedId: 'pad-s-south-left',
});

/** Unique deck identifiers for this prototype layout; shared by markings and comms. */
export const portPadLabels: Readonly<Record<string, string>> = Object.freeze({
  'pad-m-01': 'M-01',
  'pad-m-02': 'M-02',
  'pad-s-west-mid': 'S-01',
  'pad-s-south-left': 'S-02',
  'pad-s-east-mid': 'S-03',
  'pad-s-west-bottom': 'S-04',
  'pad-s-south-right': 'S-05',
  'pad-s-east-bottom': 'S-06',
});
export function portPadLabel(id: string): string {
  const label = portPadLabels[id];
  if (!label) throw Error(`Missing deck identifier for port pad ${id}`);
  return label;
}
export const assignedPadLabel = portPadLabel(portSite.assignedId);
