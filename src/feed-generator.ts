import { XMLBuilder } from 'fast-xml-parser';

const SR_API_BASE = 'https://app-api.sr.se';

interface SRImageVariants {
	square1x1?: {
		variants?: Array<{ url: string; width: number; height: number }>;
	};
}

interface SRAudioVariant {
	url: string;
	bitrate: number;
}

interface SRAudioTrack {
	id: number;
	duration: { seconds: number };
	mimeType: string;
	variants: {
		standard: SRAudioVariant | null;
		high: SRAudioVariant | null;
		low: SRAudioVariant | null;
	};
}

export interface SREpisodeAudio {
	withOrWithoutMusic: boolean;
	podcast: SRAudioTrack | null;
	broadcast: SRAudioTrack | null;
}

export interface SREpisode {
	id: string;
	title: string;
	description: string;
	published: string;
	url: string;
	imageUrl?: string;
	audio?: SREpisodeAudio;
	program: {
		id: string;
		title: string;
	};
}

export interface SRProgram {
	id: string;
	name: string;
	description?: string;
	programimage?: string;
	programurl?: string;
	archived?: boolean;
	hasPod?: boolean;
	hasBroadcast?: boolean;
	category?: {
		id: number;
		name: string;
	};
}

interface SRApiProgram {
	id: number;
	title: string;
	description?: string;
	image?: SRImageVariants;
	url?: string;
	archived?: boolean;
	programCategories?: Array<{ id: number; name: string }>;
}

interface SRApiEpisode {
	id: number;
	title: string;
	description?: string;
	published?: string;
	url?: string;
	image?: SRImageVariants;
	audio?: {
		withOrWithoutMusic?: boolean;
		podcast?: SRAudioTrack | null;
		broadcast?: SRAudioTrack | null;
	};
	program?: {
		id: number;
		title: string;
	};
}

function pickImageUrl(image?: SRImageVariants, preferredWidth = 1024): string {
	const variants = image?.square1x1?.variants;
	if (!variants?.length) {
		return '';
	}

	const match = variants.find((v) => v.width === preferredWidth);
	return match?.url ?? variants[0].url;
}

function mapAudioTrack(track: SRAudioTrack | null | undefined): {
	url: string;
	duration: number;
	mimeType: string;
} | null {
	const variant = track?.variants.standard ?? track?.variants.high ?? track?.variants.low;
	if (!track || !variant?.url) {
		return null;
	}

	return {
		url: variant.url,
		duration: track.duration?.seconds ?? 0,
		mimeType: track.mimeType ?? 'audio/mpeg',
	};
}

export function mapEpisodeAudioCapabilities(audio?: SREpisodeAudio): {
	hasPod: boolean;
	hasBroadcast: boolean;
} {
	const hasPod = !!audio?.podcast;
	const hasBroadcast = !!audio?.broadcast && (!!audio.withOrWithoutMusic || !hasPod);
	return { hasPod, hasBroadcast };
}

export function mapApiProgram(program: SRApiProgram, audio?: SREpisodeAudio): SRProgram {
	const { hasPod, hasBroadcast } = mapEpisodeAudioCapabilities(audio);
	const category = program.programCategories?.[0];

	return {
		id: String(program.id),
		name: program.title,
		description: program.description ?? '',
		programimage: pickImageUrl(program.image),
		programurl: program.url ?? '',
		archived: program.archived ?? false,
		hasPod,
		hasBroadcast,
		category: category
			? {
					id: category.id,
					name: category.name,
			  }
			: undefined,
	};
}

export function mapApiEpisode(episode: SRApiEpisode): SREpisode {
	return {
		id: String(episode.id),
		title: episode.title,
		description: episode.description ?? '',
		published: episode.published ?? '',
		url: episode.url ?? '',
		imageUrl: pickImageUrl(episode.image),
		audio: episode.audio
			? {
					withOrWithoutMusic: episode.audio.withOrWithoutMusic ?? false,
					podcast: episode.audio.podcast ?? null,
					broadcast: episode.audio.broadcast ?? null,
			  }
			: undefined,
		program: {
			id: String(episode.program?.id ?? ''),
			title: episode.program?.title ?? '',
		},
	};
}

function mapSRCategoryToiTunes(srCategoryId?: number): { category: string; subcategory?: string } {
	if (!srCategoryId) {
		return { category: 'Society & Culture' };
	}

	const categoryMap: Record<number, { category: string; subcategory?: string }> = {
		2: { category: 'Kids & Family', subcategory: 'Stories for Kids' },
		132: { category: 'Kids & Family', subcategory: 'Education for Kids' },
		82: { category: 'Society & Culture', subcategory: 'Documentary' },
		134: { category: 'Fiction', subcategory: 'Drama' },
		133: { category: 'Comedy' },
		135: { category: 'Business' },
		136: { category: 'History' },
		3: { category: 'Arts' },
		14: { category: 'Health & Fitness' },
		4: { category: 'Religion & Spirituality', subcategory: 'Philosophy' },
		5: { category: 'Music' },
		12: { category: 'Science', subcategory: 'Nature' },
		11: { category: 'News' },
		68: { category: 'News', subcategory: 'Daily News' },
		7: { category: 'Society & Culture' },
		10: { category: 'Sports' },
	};

	return categoryMap[srCategoryId] || { category: 'Society & Culture' };
}

function formatRFC2822Date(dateString: string): string {
	let date: Date;

	const dotNetDateMatch = dateString.match(/\/Date\((\d+)\)\//);
	if (dotNetDateMatch) {
		date = new Date(parseInt(dotNetDateMatch[1], 10));
	} else {
		let isoDateString = dateString;
		if (dateString.includes(' ') && dateString.endsWith('Z')) {
			isoDateString = dateString.replace(' ', 'T');
		}
		date = new Date(isoDateString);
	}

	if (isNaN(date.getTime())) {
		console.error(`Invalid date string: ${dateString}`);
		return '';
	}

	return date.toUTCString();
}

export async function fetchSRData<T>(path: string): Promise<T> {
	const response = await fetch(`${SR_API_BASE}${path}`, {
		headers: {
			Accept: 'application/json',
			'User-Agent': 'se.sr.podcastspelare/26.6.4 (iPhone; iOS 26.5)',
		},
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status}: ${response.statusText}`);
	}

	return (await response.json()) as T;
}

export async function fetchProgramInfo(programId: string): Promise<SRProgram | null> {
	try {
		const program = await fetchSRData<SRApiProgram>(`/programs/${programId}`);
		return mapApiProgram(program);
	} catch (error) {
		console.error('Failed to fetch program info:', error);
		return null;
	}
}

export async function fetchEpisodes(programId: string, take = 100): Promise<SREpisode[]> {
	const data = await fetchSRData<{ items: SRApiEpisode[] }>(
		`/episodes?programId=${programId}&skip=0&take=${take}&upcoming=false&sortDirection=desc`
	);

	return (data.items ?? []).map(mapApiEpisode);
}

async function fetchLatestEpisodeAudio(programId: string): Promise<SREpisodeAudio | undefined> {
	try {
		const data = await fetchSRData<{ items: SRApiEpisode[] }>(
			`/episodes?programId=${programId}&skip=0&take=1&upcoming=false&sortDirection=desc`
		);
		const episode = data.items?.[0];
		if (!episode?.audio) {
			return undefined;
		}

		return {
			withOrWithoutMusic: episode.audio.withOrWithoutMusic ?? false,
			podcast: episode.audio.podcast ?? null,
			broadcast: episode.audio.broadcast ?? null,
		};
	} catch {
		return undefined;
	}
}

async function mapWithConcurrency<T, R>(
	items: T[],
	concurrency: number,
	mapper: (item: T) => Promise<R>
): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let index = 0;

	async function worker() {
		while (index < items.length) {
			const currentIndex = index++;
			results[currentIndex] = await mapper(items[currentIndex]);
		}
	}

	await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
	return results;
}

/** Workers allow ~50 subrequests per invocation; keep batches under that limit. */
export const PROGRAM_CAPABILITIES_BATCH_SIZE = 45;

export async function fetchAllPrograms(): Promise<SRProgram[]> {
	const data = await fetchSRData<{ items: SRApiProgram[] }>('/programs?skip=0&take=10000');

	return (data.items ?? [])
		.map((program) => mapApiProgram(program))
		.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

export async function fetchProgramCapabilities(
	programIds: string[]
): Promise<Record<string, { hasPod: boolean; hasBroadcast: boolean }>> {
	const capabilities: Record<string, { hasPod: boolean; hasBroadcast: boolean }> = {};

	await mapWithConcurrency(programIds, 10, async (programId) => {
		const audio = await fetchLatestEpisodeAudio(programId);
		capabilities[programId] = mapEpisodeAudioCapabilities(audio);
	});

	return capabilities;
}

export function generatePodcastRSS(
	episodes: SREpisode[],
	program?: SRProgram | null,
	feedUrl?: string,
	fileType: 'download' | 'broadcast' = 'download'
): string {
	const firstEpisode = episodes[0];
	const programName = program?.name || firstEpisode?.program?.title || 'Unknown Program';
	const programDescription = program?.description || `Episodes from ${programName}`;
	const programImage = program?.programimage || firstEpisode?.imageUrl || '';
	const programUrl = program?.programurl || firstEpisode?.url || '';
	const itunesCategory = mapSRCategoryToiTunes(program?.category?.id);

	const rssObj: any = {
		'?xml': {
			'@_version': '1.0',
			'@_encoding': 'UTF-8',
		},
		rss: {
			'@_version': '2.0',
			'@_xmlns:itunes': 'http://www.itunes.com/dtds/podcast-1.0.dtd',
			'@_xmlns:content': 'http://purl.org/rss/1.0/modules/content/',
			'@_xmlns:atom': 'http://www.w3.org/2005/Atom',
			'@_xmlns:podcast': 'https://podcastindex.org/namespace/1.0',
			channel: {
				title: programName,
				link: programUrl,
				description: programDescription,
				language: 'sv-se',
				copyright: '© Sveriges Radio',
				'itunes:author': 'Sveriges Radio',
				'itunes:explicit': 'false',
				'podcast:locked': 'false',
				item: [],
			},
		},
	};

	if (itunesCategory.subcategory) {
		rssObj.rss.channel['itunes:category'] = {
			'@_text': itunesCategory.category,
			'itunes:category': {
				'@_text': itunesCategory.subcategory,
			},
		};
	} else {
		rssObj.rss.channel['itunes:category'] = {
			'@_text': itunesCategory.category,
		};
	}

	if (programImage) {
		rssObj.rss.channel['itunes:image'] = {
			'@_href': programImage,
		};
	}

	if (feedUrl) {
		rssObj.rss.channel['atom:link'] = {
			'@_href': feedUrl,
			'@_rel': 'self',
			'@_type': 'application/rss+xml',
		};
	}

	for (const episode of episodes) {
		const audioFile =
			fileType === 'broadcast'
				? mapAudioTrack(episode.audio?.broadcast ?? null)
				: mapAudioTrack(episode.audio?.podcast ?? null);

		if (!audioFile) {
			console.log(`Skipping episode ${episode.id}: no ${fileType} audio available`);
			continue;
		}

		const itemObj: any = {
			title: episode.title || `Episode ${episode.id}`,
			description: episode.description || '',
			enclosure: {
				'@_url': audioFile.url,
				'@_length': '0',
				'@_type': audioFile.mimeType,
			},
			guid: {
				'@_isPermaLink': 'false',
				'#text': episode.id,
			},
			'itunes:explicit': 'false',
		};

		if (episode.published) {
			const pubDate = formatRFC2822Date(episode.published);
			if (pubDate) {
				itemObj.pubDate = pubDate;
			}
		}

		if (audioFile.duration > 0) {
			itemObj['itunes:duration'] = String(audioFile.duration);
		}

		if (episode.url) {
			itemObj.link = episode.url;
		}

		if (episode.imageUrl) {
			itemObj['itunes:image'] = {
				'@_href': episode.imageUrl,
			};
		}

		rssObj.rss.channel.item.push(itemObj);
	}

	const builder = new XMLBuilder({
		attributeNamePrefix: '@_',
		ignoreAttributes: false,
		format: true,
		indentBy: '  ',
		suppressEmptyNode: true,
	});

	return builder.build(rssObj);
}
