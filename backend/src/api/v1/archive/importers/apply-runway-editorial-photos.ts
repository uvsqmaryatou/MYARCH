import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { MongoAdapter } from '../../../../database';
import { ArchiveContent } from '../archive.model';

dotenv.config();

const photos = [
  {
    image: '/media/fashion-editorial-01.jpg',
    credit: 'Kenula Abeywickrama',
    url: 'https://unsplash.com/photos/model-walks-down-a-runway-at-a-fashion-show-rRW3DVOFuIY',
  },
  {
    image: '/media/fashion-editorial-02.jpg',
    credit: 'Kenula Abeywickrama',
    url: 'https://unsplash.com/photos/fashion-model-walks-runway-in-stylish-outfit-q4zfR5vfY_U',
  },
  {
    image: '/media/fashion-editorial-03.jpg',
    credit: 'Lena Ruffinatto',
    url: 'https://unsplash.com/photos/models-walk-during-a-fashion-show-backstage-316484bgQS4',
  },
  {
    image: '/media/fashion-editorial-04.jpg',
    credit: 'Joel Mott',
    url: 'https://unsplash.com/photos/woman-wearing-floral-dress-at-the-street-kvxohKMEWbE',
  },
  {
    image: '/media/fashion-editorial-05.jpg',
    credit: 'Jayson Hinrichsen',
    url: 'https://unsplash.com/photos/woman-wearing-denim-jacket-c7Rty-qE79o',
  },
];

function photoFor(id: string) {
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return photos[hash % photos.length];
}

async function main() {
  await MongoAdapter.connect();
  const looks = await ArchiveContent.find({ type: 'look', source: 'vogue-runway-weburl-dataset' }).select('_id').lean();
  if (looks.length) {
    await ArchiveContent.bulkWrite(looks.map(({ _id }) => {
      const photo = photoFor(String(_id));
      return {
        updateOne: {
          filter: { _id },
          update: {
            $set: {
              image: photo.image,
              imageSource: `Illustration photo Unsplash par ${photo.credit}; ce n’est pas la photo du look Vogue.`,
              imageLicense: 'Unsplash License',
              imageCreditUrl: photo.url,
            },
          },
        },
      };
    }), { ordered: false });
  }
  console.log(`Runway stock photography applied to ${looks.length} looks.`);
  await mongoose.disconnect();
}

main().catch(async error => {
  console.error(`Could not apply runway photos: ${error instanceof Error ? error.message : String(error)}`);
  await mongoose.disconnect().catch(() => undefined);
  process.exitCode = 1;
});
