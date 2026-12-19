import { nanoid } from "nanoid";

export function createElementId(): string {
  return nanoid(12);
}

export function createGroupId(): string {
  return nanoid(12);
}

export function createAssetId(): string {
  return nanoid(16);
}
