import { CollisionWorld3D } from '../../src/physics/3d/index.js';
import { MovingCourse } from './MovingCourse.js';
import { walkingCourse, walkingSpawns } from './WalkingCourse.js';
import { runWalkingDemo } from './WalkingDemo.js';
runWalkingDemo(() => {
  const { root, collision } = walkingCourse();
  const world = new CollisionWorld3D();
  world.addMesh('course', collision);
  const platforms = new MovingCourse(world);
  root.add(platforms.root);
  return {
    root,
    world,
    platforms,
    spawns: Object.entries(walkingSpawns).map(([id, location]) => ({
      id,
      ...location,
    })),
    summary: 'Collision course',
  };
});
