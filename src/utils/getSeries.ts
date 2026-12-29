import type { CollectionEntry } from "astro:content";
import { slugifyStr } from "./slugify";

export interface PostSeriesInfo {
  name: string;
  order: number;
  group?: string;
  groupOrder?: number;
}

export interface SeriesGroupSummary {
  name: string;
  slug: string;
  order: number;
  count: number;
}

export interface SeriesGroupMeta extends SeriesGroupSummary {
  posts: CollectionEntry<"posts">[];
}

export interface SeriesMeta {
  name: string;
  slug: string;
  count: number;
  latestDate: Date;
  groups: SeriesGroupSummary[];
}

const DEFAULT_FALLBACK_GROUP = "综合";

/**
 * 解析文章的 series 字段为统一对象
 */
export function getPostSeriesInfo(
  series: CollectionEntry<"posts">["data"]["series"]
): PostSeriesInfo | null {
  if (!series) return null;
  if (typeof series === "string") {
    return { name: series.trim(), order: 1 };
  }
  const group = series.group?.trim();
  return {
    name: series.name.trim(),
    order: typeof series.order === "number" ? series.order : 1,
    ...(group ? { group } : {}),
    ...(typeof series.groupOrder === "number"
      ? { groupOrder: series.groupOrder }
      : {}),
  };
}

function comparePostsWithinGroup(
  a: CollectionEntry<"posts">,
  b: CollectionEntry<"posts">
): number {
  const infoA = getPostSeriesInfo(a.data.series)!;
  const infoB = getPostSeriesInfo(b.data.series)!;

  if (infoA.order !== infoB.order) {
    return infoA.order - infoB.order;
  }

  return (
    new Date(a.data.pubDatetime).getTime() -
    new Date(b.data.pubDatetime).getTime()
  );
}

/**
 * 获取指定专栏系列的二级分组结构。
 * 若该专栏下没有任何文章配置 group，则返回空数组（保持平铺展示）。
 */
export function getGroupedPostsBySeries(
  posts: CollectionEntry<"posts">[],
  seriesName: string
): SeriesGroupMeta[] {
  const matched = posts.filter(post => {
    if (post.data.draft) return false;
    const info = getPostSeriesInfo(post.data.series);
    return (
      info && (info.name === seriesName || slugifyStr(info.name) === seriesName)
    );
  });

  const hasAnyGroup = matched.some(post =>
    Boolean(getPostSeriesInfo(post.data.series)?.group)
  );
  if (!hasAnyGroup) return [];

  const groupMap = new Map<
    string,
    {
      posts: CollectionEntry<"posts">[];
      explicitOrder: number;
      minPostOrder: number;
      earliestPub: number;
    }
  >();

  for (const post of matched) {
    const info = getPostSeriesInfo(post.data.series)!;
    const groupName = info.group ?? DEFAULT_FALLBACK_GROUP;
    const pubTime = new Date(post.data.pubDatetime).getTime();
    const explicitOrder =
      info.group === undefined
        ? Number.MAX_SAFE_INTEGER
        : (info.groupOrder ?? Number.MAX_SAFE_INTEGER);

    const existing = groupMap.get(groupName);
    if (existing) {
      existing.posts.push(post);
      if (explicitOrder < existing.explicitOrder) {
        existing.explicitOrder = explicitOrder;
      }
      if (info.order < existing.minPostOrder) {
        existing.minPostOrder = info.order;
      }
      if (pubTime < existing.earliestPub) {
        existing.earliestPub = pubTime;
      }
    } else {
      groupMap.set(groupName, {
        posts: [post],
        explicitOrder,
        minPostOrder: info.order,
        earliestPub: pubTime,
      });
    }
  }

  return Array.from(groupMap.entries())
    .sort(([, a], [, b]) => {
      if (a.explicitOrder !== b.explicitOrder) {
        return a.explicitOrder - b.explicitOrder;
      }
      if (a.minPostOrder !== b.minPostOrder) {
        return a.minPostOrder - b.minPostOrder;
      }
      return a.earliestPub - b.earliestPub;
    })
    .map(([name, data], idx) => {
      const sortedPosts = [...data.posts].sort(comparePostsWithinGroup);
      return {
        name,
        slug: slugifyStr(name),
        order:
          data.explicitOrder === Number.MAX_SAFE_INTEGER
            ? idx + 1
            : data.explicitOrder,
        count: sortedPosts.length,
        posts: sortedPosts,
      };
    });
}

/**
 * 获取全站所有专栏系列列表
 */
export function getUniqueSeries(
  posts: CollectionEntry<"posts">[]
): SeriesMeta[] {
  const map = new Map<string, { count: number; latestDate: Date }>();

  for (const post of posts) {
    if (post.data.draft) continue;
    const info = getPostSeriesInfo(post.data.series);
    if (!info) continue;

    const existing = map.get(info.name);
    const postDate = new Date(post.data.modDatetime ?? post.data.pubDatetime);

    if (existing) {
      existing.count += 1;
      if (postDate > existing.latestDate) {
        existing.latestDate = postDate;
      }
    } else {
      map.set(info.name, {
        count: 1,
        latestDate: postDate,
      });
    }
  }

  const result: SeriesMeta[] = [];
  for (const [name, data] of map.entries()) {
    const groups = getGroupedPostsBySeries(posts, name).map(
      ({ name: groupName, slug, order, count }) => ({
        name: groupName,
        slug,
        order,
        count,
      })
    );
    result.push({
      name,
      slug: slugifyStr(name),
      count: data.count,
      latestDate: data.latestDate,
      groups,
    });
  }

  // 按最新更新时间降序排列
  return result.sort((a, b) => b.latestDate.getTime() - a.latestDate.getTime());
}

/**
 * 获取指定专栏系列的所有文章：
 * 若专栏启用了二级分组，则按「分组顺序 → 组内 order → 发布时间」展开；
 * 否则按原规则「order → 发布时间」升序排列。
 */
export function getPostsBySeries(
  posts: CollectionEntry<"posts">[],
  seriesName: string
): CollectionEntry<"posts">[] {
  const grouped = getGroupedPostsBySeries(posts, seriesName);
  if (grouped.length > 0) {
    return grouped.flatMap(g => g.posts);
  }

  return posts
    .filter(post => {
      if (post.data.draft) return false;
      const info = getPostSeriesInfo(post.data.series);
      return (
        info &&
        (info.name === seriesName || slugifyStr(info.name) === seriesName)
      );
    })
    .sort(comparePostsWithinGroup);
}
