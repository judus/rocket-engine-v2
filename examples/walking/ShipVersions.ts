/** Frozen comparison deliveries, not runtime scaling of ship geometry. */
export const shipVersions = {
  v32: {
    id: 'v32',
    lighting: 'legacy',
    indirectFill: false,
    label: 'V32 · original',
    sha256: 'aaab87052dd6afe0cb11f5adabb644a30cfa25abe1bdeb894dd035df0cdfdd1a',
  },
  v34: {
    id: 'v34',
    lighting: 'legacy',
    indirectFill: false,
    label: 'V34 · enlarged',
    sha256: '86211897a031dbb637210cc6d87e76dd520143279744e26103a317a6aca6ef01',
  },
  v35: {
    id: 'v35',
    lighting: 'point',
    indirectFill: false,
    label: 'V35 · materials & lights',
    sha256: '4c6b94451e1c6bc4a3cb1d06b72545b7bc46cd803b2073fb8c2abff625a641f0',
  },
  v40: {
    id: 'v40',
    lighting: 'spot',
    indirectFill: false,
    label: 'V40 · downward spotlights',
    sha256: '5b55c3f7d9267142dddfb8fbf1c84cd4ee1c50a825287a8e14296e6a2a9f0e24',
  },
  v41: {
    id: 'v41',
    lighting: 'spot',
    indirectFill: false,
    label: 'V41 · clear ceiling & spots',
    sha256: 'dba13724aade6eab1e93d6aa5fa97573b6f30578fb67a7056e87b5f30fd398f5',
  },
  v42: {
    id: 'v42',
    lighting: 'spot',
    indirectFill: true,
    label: 'V42 · broader lights & indirect fill',
    sha256: '7359c93c8778bd35585be029177c76f38c087dcb21d116d2704a3bd4bddd45f0',
  },
  v43: {
    id: 'v43',
    lighting: 'spot',
    indirectFill: true,
    label: 'V43 · structural repairs',
    sha256: '457386610e1e5bc85c03184ca643b2298633800431d6c0b785589d1dd3ddd1ed',
  },
  v45: {
    id: 'v45',
    lighting: 'spot',
    indirectFill: true,
    label: 'V45 · interior fit & materials',
    sha256: '57273b9f62dfa8ef765203d59b3ae00b5c88342db47ea59f86cd8c33b63b06d2',
  },
  v46: {
    id: 'v46',
    lighting: 'spot',
    indirectFill: true,
    label: 'V46 · interior detail & reactor glass',
    sha256: '9ea8138e0017c35a53a680d22fd0af09b0b5632cb19f6cbbe9c976881feb65bd',
  },
  v47: {
    id: 'v47',
    lighting: 'spot',
    indirectFill: true,
    label: 'V47 · balanced room lamps',
    sha256: '4eda65233b116c6d39cf1ff1bb66886931bfc1124932b0e223de644724a43561',
  },
  v48: {
    id: 'v48',
    lighting: 'spot',
    indirectFill: true,
    label: 'V48 · floor regions & seam repairs',
    sha256: 'a43296c1882f6c98cdcbe86ec19267663b39aa34399d9950adce3b007e482207',
  },
  v49: {
    id: 'v49',
    lighting: 'spot',
    indirectFill: true,
    label: 'V49 · wider doors & corridor reactor windows',
    sha256: '538c4a01b33aab71116b7b0ddc8d96b15ff365f54ba945f860ebe62e913654bc',
  },
  v85: {
    id: 'v85',
    lighting: 'spot',
    indirectFill: true,
    label: 'V85 · assembled ship & V105 cockpit',
    sha256: 'f697d009fd128b8907e8eced844a9c3c389d9a41d3a16d637b79ec64de4fb10f',
  },
  v86: {
    id: 'v86',
    lighting: 'spot',
    indirectFill: true,
    label: 'V86 · clean export & white accents',
    sha256: '84acc82bf76c2108fe10cd27074063155ddb693e75a9666e5a14a38a7dda9e0e',
  },
  v94: {
    id: 'v94',
    lighting: 'spot',
    indirectFill: true,
    label: 'V94 · cleaned structure & standby displays',
    sha256: 'c6a432ebdafcf10be47d2f4e5dd193eac085c208e1b40de48ab73b6adf55b813',
  },
  v95: {
    id: 'v95',
    lighting: 'spot',
    indirectFill: true,
    label: 'V95 · open doorways & stairwell repair',
    sha256: '61aac630028386730a162d91fc6e7290fb86e70ac0941210f33e99163cc63bb0',
  },
  v97: {
    id: 'v97',
    lighting: 'spot',
    indirectFill: true,
    label: 'V97 · stairwell fascia & cockpit wall joins',
    sha256: '37957cbff2cb84f2f952e7a8455824c31476b252de176dc86fab46033b289eab',
  },
} as const;
export function resolveShipVersion(value: string | null) {
  const id = value ?? 'v97';
  if (
    id !== 'v32' &&
    id !== 'v34' &&
    id !== 'v35' &&
    id !== 'v40' &&
    id !== 'v41' &&
    id !== 'v42' &&
    id !== 'v43' &&
    id !== 'v45' &&
    id !== 'v46' &&
    id !== 'v47' &&
    id !== 'v48' &&
    id !== 'v49' &&
    id !== 'v85' &&
    id !== 'v86' &&
    id !== 'v94' &&
    id !== 'v95' &&
    id !== 'v97'
  )
    throw new Error(`Unknown ship layout: ${id}`);
  return shipVersions[id];
}
