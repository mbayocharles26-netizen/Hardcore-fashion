import Image from 'next/image';
import Link from 'next/link';
import { ArchiveSlideshow } from '@/components/archive-slideshow';
import { BannerSlider } from '@/components/banner-slider';
import { ProductGrid } from '@/components/product-card';
import { getBanners, getLookbook, getProducts } from '@/lib/data';
import { mediaUrl } from '@/lib/format';

export const revalidate = 60;

export default async function Home() {
  const [products, lookbook, banners] = await Promise.all([getProducts(), getLookbook(), getBanners()]);
  const featured = products.filter((p) => p.is_featured);
  const picks = [...featured, ...products.filter((p) => !p.is_featured)].slice(0, 8);
  const categories = [...new Map(products.filter((p) => p.category && p.images[0]).map((p) => [p.category!.id, p])).values()]
    .sort((a, b) => a.category!.sort_order - b.category!.sort_order).slice(0, 4);
  const story = products.find((p) => p.slug === 'thorn-h-hoodie');

  return (
    <>
      {banners.length > 0 ? <BannerSlider banners={banners} /> : <h1 className="sr-only">Hardcore Fashion</h1>}

      <section className="wrap pt-16 lg:pt-24">
        <div className="mb-8 flex items-end justify-between gap-4">
          <h2 className="display text-3xl lg:text-4xl">Our picks</h2>
          <Link href="/shop" className="link shrink-0 font-medium">See all {products.length}</Link>
        </div>
        <ProductGrid products={picks} />
      </section>

      {story && story.images.length > 1 && (
        <section className="mt-20 grid bg-[#e9e4d8] lg:mt-28 lg:grid-cols-2">
          <div className="relative aspect-square lg:aspect-auto lg:min-h-[38rem]">
            <Image src={mediaUrl(story.images[1].path)} alt="Close-up of the stitched thorn sleeve and H" fill sizes="(min-width:1024px) 50vw, 100vw" className="object-cover" />
          </div>
          <div className="flex flex-col items-start justify-center px-4 py-12 sm:px-6 lg:px-16">
            <h2 className="display text-4xl lg:text-6xl">{story.name}</h2>
            <p className="mt-5 max-w-md text-lg">{story.description}</p>
            <Link href={`/product/${story.slug}`} className="btn mt-8">See the hoodie</Link>
          </div>
        </section>
      )}

      <section className="wrap pt-20 lg:pt-28">
        <h2 className="display mb-8 text-3xl lg:text-4xl">Shop by category</h2>
        <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
          {categories.map((p) => (
            <li key={p.id}>
              <Link href={`/shop?category=${p.category!.slug}`} className="group relative block aspect-[4/5] overflow-hidden bg-mist">
                <Image src={mediaUrl(p.images[0].path)} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover" />
                <span className="absolute bottom-0 left-0 bg-white px-4 py-2.5 font-bold group-hover:bg-ink group-hover:text-white">{p.category!.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {lookbook.length > 0 && (
        <section className="on-dark mt-20 -mb-24 bg-ink py-14 text-white lg:mt-28 lg:py-20">
          <div className="wrap mb-8 flex flex-wrap items-end justify-between gap-4 lg:mb-10">
            <h2 className="display text-4xl lg:text-6xl">Moments worth seeing</h2>
            <Link href="/archives" className="link shrink-0 py-1 font-medium decoration-white/40 hover:decoration-white">Open the archives</Link>
          </div>
          <ArchiveSlideshow items={lookbook} />
        </section>
      )}
    </>
  );
}
