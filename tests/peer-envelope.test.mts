import { register, check } from "./node.mts";
import { peerEnvelopeCases } from "./peer-envelope-cases.ts";

peerEnvelopeCases(register, check);
