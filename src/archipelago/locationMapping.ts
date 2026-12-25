import type { Logic } from '../logic/Logic';

function normalizeApLocationName(name: string): string {
    return name.replaceAll('’', "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

function getAreaShortName(areaId: string): string {
    const parts = areaId.split('\\').filter(Boolean);
    return parts.at(-1) ?? areaId;
}

// The package contains every location, even when the slot disables grass.
// The AP version string was shared across incompatible catalogues.
export function usesLegacyCatalogue(names: Record<number, string> = {}) {
    const catalogue = new Set(Object.values(names));
    return (
        catalogue.has('Ancient Cistern - Grass Patch 33') &&
        !catalogue.has('Floria Waterfall - Grass Patch 1')
    );
}

export function buildSshdApLocationResolver(logic: Logic, legacy = false) {
    const historical = new Map<string, string>();
    const exactAliases = new Map<string, string>();
    const normalizedAliases = new Map<string, string>();
    const virtualLocationsBySuffix = new Map<string, string>();

    const addAlias = (alias: string, target: string) => {
        exactAliases.set(alias, target);
        normalizedAliases.set(normalizeApLocationName(alias), target);
    };

    for (const [fullName, checkInfo] of Object.entries(logic.checks)) {
        // Logic-only cube flags share a display name with the real AP check.
        if (checkInfo.type === 'tr_dummy') continue;
        // Map old packages through the physical ID before considering reused
        // names. New mine patches have no equivalent in the old catalogue.
        const oldName = fullName.slice(fullName.lastIndexOf('\\') + 1);
        const renamed =
            oldName !== checkInfo.name &&
            ['grass', 'grass_blade', 'pot', 'bird_statue'].includes(
                checkInfo.type,
            );
        if (legacy && renamed) {
            if (!oldName.includes('[e767692]')) addAlias(oldName, fullName);
            continue;
        }
        addAlias(checkInfo.name, fullName);
        if (renamed && !oldName.includes('[e767692]')) {
            historical.set(oldName, fullName);
        }
        if (checkInfo.type === 'goddess_cube') {
            addAlias(`${checkInfo.name} (Cube Strike)`, fullName);
        }
    }

    for (const [name, id] of historical) {
        if (!exactAliases.has(name)) addAlias(name, id);
    }

    for (const area of Object.values(logic.areaGraph.areas)) {
        if (area.abstract) {
            continue;
        }
        for (const location of area.locations) {
            if (
                location.type !== 'virtualLocation' ||
                !location.id.startsWith('\\') ||
                location.id.slice(1).includes('\\')
            ) {
                continue;
            }

            addAlias(
                `${getAreaShortName(area.id)} - ${location.id.slice(1)}`,
                location.id,
            );
            virtualLocationsBySuffix.set(
                normalizeApLocationName(location.id.slice(1)),
                location.id,
            );
        }
    }

    return (apLocationName: string) => {
        const direct =
            exactAliases.get(apLocationName) ??
            normalizedAliases.get(normalizeApLocationName(apLocationName));
        if (direct !== undefined) {
            return direct;
        }

        const separatorIndex = apLocationName.indexOf(' - ');
        if (separatorIndex === -1) {
            return undefined;
        }

        return virtualLocationsBySuffix.get(
            normalizeApLocationName(apLocationName.slice(separatorIndex + 3)),
        );
    };
}
