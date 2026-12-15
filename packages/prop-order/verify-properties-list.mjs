import css from '@webref/css';
import { definitionSyntax } from 'css-tree';

import { order } from './order.mjs';

const existingProperties = new Set(order);
const properties = new Set();

const constituentPropertiesGraph = [];
const shorthands = new Map();
const logicalPropertyGroups = new Map();
const canonicalLonghands = new Map();
const canonicalOrderPairs = new Set();

const listedProperties = (await css.listAll()).properties;

for (const property of listedProperties) {
	if (property.name.startsWith('-webkit-')) {
		continue;
	}

	if (property.name.startsWith('-moz-')) {
		continue;
	}

	if (property.name.startsWith('-ms-')) {
		continue;
	}

	if (property.name.startsWith('-o-')) {
		continue;
	}

	if (property.name.startsWith('tbd-') || property.name.includes('-tbd-') || property.name.endsWith('-tbd')) {
		continue;
	}

	properties.add(property.name);

	if (property.logicalPropertyGroup) {
		const group = logicalPropertyGroups.get(property.logicalPropertyGroup) ?? new Set();
		group.add(property.name);
		logicalPropertyGroups.set(property.logicalPropertyGroup, group);
	}

	if (property.longhands?.length) {
		property.longhands.forEach((x) => {
			constituentPropertiesGraph.push([x, property.name])
		})

		if (property.longhands.length > 1) {
			canonicalLonghands.set(property.name, property.longhands);
		}
	}

	if (property.resetLonghands?.length) {
		property.resetLonghands.forEach((x) => {
			constituentPropertiesGraph.push([x, property.name])
		})
	}

	if (property.longhands?.length || property.resetLonghands?.length) {
		let list = shorthands.get(property.name) ?? new Set();

		if (property.longhands?.length) {
			property.longhands.forEach((x) => list.add(x));
		}

		if (property.resetLonghands?.length) {
			property.resetLonghands.forEach((x) => list.add(x));
		}

		// https://github.com/mdn/content/pull/45683
		if (property.name === 'animation') {
			list.add('animation-range-end');
			list.add('animation-range-start');
			list.add('animation-delay-end');
			list.add('animation-composition');
			list.add('animation-trigger');
		} else if (property.name === 'background') {
			list.add('background-blend-mode');
		} else if (property.name === 'border') {
			list.add('border-image-outset');
			list.add('border-image-repeat');
			list.add('border-image-slice');
			list.add('border-image-source');
			list.add('border-image-width');
		} else if (property.name === 'font') {
			list.add('font-feature-settings');
			list.add('font-kerning');
			list.add('font-language-override');
			list.add('font-optical-sizing');
			list.add('font-size-adjust');
			list.add('font-variant-alternates');
			list.add('font-variant-caps');
			list.add('font-variant-east-asian');
			list.add('font-variant-emoji');
			list.add('font-variant-ligatures');
			list.add('font-variant-numeric');
			list.add('font-variant-position');
			list.add('font-variation-settings');
		} else if (property.name === 'mask') {
			list.add('mask-border-mode');
			list.add('mask-border-outset');
			list.add('mask-border-repeat');
			list.add('mask-border-slice');
			list.add('mask-border-source');
			list.add('mask-border-width');
		}

		shorthands.set(property.name, list);
	}

	if (property.logicalPropertyGroup) {
		let list = shorthands.get(property.logicalPropertyGroup) ?? new Set();

		list.add(property.name);

		shorthands.set(property.logicalPropertyGroup, list);
	}
}

{
	const propertyNames = Array.from(properties);
	propertyNames.sort((a, b) => a.localeCompare(b));

	let hasMissingProperties;
	for (let i = 0; i < propertyNames.length; i++) {
		const property = propertyNames[i];
		if (existingProperties.has(property)) {
			continue;
		}

		console.warn(`missing property : "${property}"`);
		hasMissingProperties = true;
	}

	if (hasMissingProperties) {
		process.exit(1);
	}
}

{
	const existingPropertyNames = Array.from(existingProperties);
	existingPropertyNames.sort((a, b) => a.localeCompare(b));

	let hasUnknownProperties;
	for (let i = 0; i < existingPropertyNames.length; i++) {
		const property = existingPropertyNames[i];
		if (properties.has(property)) {
			continue;
		}

		console.warn(`unknown property : "${property}"`);
		hasUnknownProperties = true;
	}

	if (hasUnknownProperties) {
		process.exit(1);
	}
}

{
	let hasIncorrectShorthandOrders;
	for (let i = 0; i < order.length; i++) {
		const longhandsForShorthand = shorthands.get(order[i]);
		if (!longhandsForShorthand) {
			continue;
		}

		for (const longhandForShorthand of longhandsForShorthand) {
			const longhandIndex = order.findIndex((x) => x === longhandForShorthand);

			if (i > longhandIndex) {
				console.warn(`property ordered before a corresponding shorthand : "${longhandForShorthand}" must come after "${order[i]}"`);
				hasIncorrectShorthandOrders = true;
			}
		}
	}

	if (hasIncorrectShorthandOrders) {
		process.exit(1);
	}
}

{
	let hasIncorrectLonghandOrders;

	const ignoredCanonicalShorthands = new Set([
		'border-bottom-radius',
		'corner-bottom-shape',
	]);

	for (const [shorthand, longhands] of canonicalLonghands) {
		if (ignoredCanonicalShorthands.has(shorthand)) {
			continue;
		}

		for (let i = 0; i < longhands.length - 1; i++) {
			const a = longhands[i];
			const b = longhands[i + 1];
			const aIndex = order.indexOf(a);
			const bIndex = order.indexOf(b);

			if (aIndex === -1 || bIndex === -1) {
				continue;
			}

			canonicalOrderPairs.add(`${a}|${b}`);

			if (aIndex < bIndex) {
				continue;
			}

			console.warn(`longhand order is inconsistent : "${a}" must come before "${b}" for "${shorthand}"`);
			hasIncorrectLonghandOrders = true;
		}
	}

	for (const pair of Array.from(canonicalOrderPairs)) {
		const [a, b] = pair.split('|');

		for (const property of order) {
			if (!property.startsWith(`${a}-`)) {
				continue;
			}

			const counterpart = `${b}${property.slice(a.length)}`;

			if (!existingProperties.has(counterpart)) {
				continue;
			}

			canonicalOrderPairs.add(`${property}|${counterpart}`);
		}
	}

	if (hasIncorrectLonghandOrders) {
		process.exit(1);
	}
}

{
	const physicalDirections = new Set(['top', 'right', 'bottom', 'left', 'x', 'y']);
	const physicalTokens = new Set([...physicalDirections, 'width', 'height']);
	const logicalTokens = new Set(['inline', 'block', 'start', 'end']);

	const normalizedGroups = new Map();
	for (const property of order) {
		const tokens = property.split('-');
		const normalized = [];

		for (const token of tokens) {
			if (physicalDirections.has(token) || logicalTokens.has(token)) {
				if (normalized.at(-1) !== '*') {
					normalized.push('*');
				}
			} else {
				normalized.push(token);
			}
		}

		if (!normalized.includes('*')) {
			continue;
		}

		const key = normalized.join('-');
		const group = normalizedGroups.get(key) ?? [];
		group.push(property);
		normalizedGroups.set(key, group);
	}

	const propertyIndexes = new Map(order.map((property, index) => [property, index]));
	const reportedPairs = new Set();
	let hasIncorrectPhysicalOrders;

	for (const group of [...normalizedGroups.values(), ...logicalPropertyGroups.values()]) {
		const physicalProperties = [];
		const logicalProperties = [];

		for (const property of group) {
			const tokens = property.split('-');
			const hasLogicalToken = tokens.some((token) => logicalTokens.has(token));

			if (hasLogicalToken) {
				logicalProperties.push(property);
			} else if (tokens.some((token) => physicalTokens.has(token))) {
				physicalProperties.push(property);
			}
		}

		for (const physicalProperty of physicalProperties) {
			for (const logicalProperty of logicalProperties) {
				if (propertyIndexes.get(physicalProperty) < propertyIndexes.get(logicalProperty)) {
					continue;
				}

				const pair = `${physicalProperty}|${logicalProperty}`;
				if (reportedPairs.has(pair)) {
					continue;
				}

				reportedPairs.add(pair);
				console.warn(`property order is inconsistent : "${logicalProperty}" must come after "${physicalProperty}"`);
				hasIncorrectPhysicalOrders = true;
			}
		}
	}

	if (hasIncorrectPhysicalOrders) {
		process.exit(1);
	}
}

{
	let hasInconsistentOrders;

	const orderedTokens = [
		['row', 'column'],
		['inline', 'block'],
		['top', 'right', 'bottom', 'left'],
		['start', 'end'],
		['inside', 'outside'],
		['before', 'after'],
		['back', 'front'],
		['width', 'height'],
		['x', 'y'],
		['cx', 'cy'],
		['rx', 'ry'],
		['min', 'max'],
	];

	const normalizedTokens = order.map((property) => {
		return property.split('-').map((token) => {
			if (token === 'rows') {
				return 'row';
			}

			if (token === 'columns') {
				return 'column';
			}

			if (token === 'up') {
				return 'top';
			}

			if (token === 'down') {
				return 'bottom';
			}

			return token;
		});
	});

	for (const tokenOrder of orderedTokens) {
		const tokenRanks = new Map(tokenOrder.map((token, index) => [token, index]));
		const propertyGroups = new Map();

		for (let i = 0; i < order.length; i++) {
			const tokens = normalizedTokens[i];

			for (let j = 0; j < tokens.length; j++) {
				if (!tokenRanks.has(tokens[j])) {
					continue;
				}

				const key = `${tokens.map((token, index) => index === j ? '*' : token).join('-')}@${j}`;
				let group = propertyGroups.get(key);

				if (!group) {
					group = [];
					propertyGroups.set(key, group);
				}

				group.push({
					name: order[i],
					rank: tokenRanks.get(tokens[j]),
				});
			}
		}

		for (const group of propertyGroups.values()) {
			for (let i = 1; i < group.length; i++) {
				if (group[i - 1].rank <= group[i].rank) {
					continue;
				}

				if (canonicalOrderPairs.has(`${group[i - 1].name}|${group[i].name}`)) {
					continue;
				}

				console.warn(`property order is inconsistent : "${group[i].name}" must come after "${group[i - 1].name}"`);
				hasInconsistentOrders = true;
			}
		}
	}

	if (hasInconsistentOrders) {
		process.exit(1);
	}
}
