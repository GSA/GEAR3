export interface ITBricksStatus {
  Id: number;
  Keyname: string;
  Description: string;
}

export interface ITBricksStandard {
  id: number;
  name: string;
  status: string;
}

export interface ITBrick {
  name: string;
  statusId: number;
  status: string;
  standards: ITBricksStandard[];
}

export interface ITBricksCategory {
  id: number;
  name: string;
  bricks: ITBrick[];
}

export interface ITBricksWall {
  id: number;
  name: string;
  description: string;
  brickCount: number;
  categories: ITBricksCategory[];
}

export interface ITBricksBlueprint {
  id: number;
  name: string;
  description: string;
  brickCount: number;
  walls: ITBricksWall[];
}

export interface ITBricks {
  statuses: ITBricksStatus[];
  blueprints: ITBricksBlueprint[];
}
