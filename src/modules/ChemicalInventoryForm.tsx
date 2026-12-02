import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, Beaker, Check, CheckCircle2, ChevronDown, FileSpreadsheet, Lock, Plus, Printer, Save,
  Search, ShieldAlert, ShieldCheck, Trash2, X,
} from 'lucide-react';
import {
  InventorySaveStatus,
  loadInventoryPayload,
  useHybridAutoSave,
  useInventoryGrid,
} from '../utils/inventoryDataEntry';
import type { InventoryRestGet, InventoryRestSet } from '../utils/inventoryDataEntry';

/**
 * Epyllion Group Chemical Inventory List (CIL 2.0)
 * ZDHC CMSIG / ZDHC MRSL V3.1 / Higg FEM 4.0
 * Saved per unit & year to inventory_data/${selectedUnit}_${selectedYear}_chemical (+ localStorage draft).
 */

// ============================================================
// REFERENCE LISTS (generated from the CIL 2.0 workbook "Look-up" sheet)
// ============================================================
const H_STATEMENTS: Record<string, { title: string; items: string[] }> = {
  "H-200": { title: "H-200 PHYSICAL HAZARDS", items: ["H200: Unstable explosive", "H201: Explosive; mass explosion hazard", "H202: Explosive; severe projection hazard", "H203: Explosive; fire, blast or projection hazard", "H204: Fire or projection hazard", "H205: May mass explode in fire", "H206: Fire, blast or projection hazard: increased risk of explosion if desensitizing agent is reduced", "H207: Fire or projection hazard: increased risk of explosion if desensitizing agent is reduced", "H208: Fire hazard; increased risk of explosion if desensitizing agent is reduced", "H209: Explosive", "H210: Very sensitive", "H211: May be sensitive", "H220: Extremely flammable gas", "H221: Flammable gas", "H222: Extremely flammable aerosol", "H223: Flammable aerosol", "H224: Extremely flammable liquid and vapour", "H225: Highly flammable liquid and vapour", "H226: Flammable liquid and vapour", "H227: Combustible liquid", "H228: Flammable solid", "H229: Pressurized container: may burst if heated", "H230: May react explosively even in the absence of air", "H231: May react explosively even in the absence of air at elevated pressure and/or temperature", "H232: May ignite spontancously if exposed to air", "H240: Heating may cause an explosion", "H241: Heating may cause a fire or explosion", "H242: Heating may cause a fire", "H250: Catches fire spontaneously if exposed to air", "H251: Self-heating; may catch fire", "H252: Self-heating in large quantities; may catch fire", "H260: In contact with water releases flammable gases which may ignite spontaneously", "H261: In contact with water releases flammable gas", "H270: May cause or intensify fire; oxidizer", "H271: May cause fire or explosion; strong oxidizer", "H272: May intensify fire; oxidizer", "H280: Contains gas under pressure; may explode if heated", "H281: Contains refrigerated gas; may cause cryogenic burns or injury", "H282: Extremely flammable chemical under pressure: may explode if heated", "H283: Flammable chemical under pressure: may explode if heated", "H284: Chemical under pressure: may explode if heated", "H290: May be corrosive to metals"] },
  "H-300": { title: "H-300 HEALTH HAZARDS", items: ["H300 Fatal if swallowed", "H301 Toxic if swalloed", "H302 Harmful if swallowed", "H303: May be harmful if swallowed", "H304: May be fatal if swallowed and enters airways", "H305: May be fatal if swallowed and enters airways", "H310: Fatal in contact with skin", "H311: Toxic in contact with skin", "H312: Harmful in contact with skin", "H313: May be harmful in contact with skin", "H314: Causes severe skin burns and eye damage", "H315: Causes skin irritation", "H316: Causes mild skin irritation", "H317: May cause an allergic skin reaction", "H318: Causes serious eye damage", "H319: Causes serious eye irritation", "H320: Causes eye irritation", "H330: Fatal if inhaled", "H331: Toxic if inhaled", "H332: Harmful if inhaled", "H334: May cause allergy or asthma symptoms or breathing diffi culties if inhaled", "H335: May cause respiratory irritation", "H336: May cause drowsiness or dizziness", "H340: May cause genetic defects", "H341: Suspected of causing genetic defects", "H350: May cause cancer", "H350i: May cause cancer by inhalation", "H351: Suspected of causing cancer", "H360: May damage fertility or the unborn child", "H360F: May damage fertility", "H360D: May damage the unborn child", "H360FD: May damage fertility. May damage the unborn child", "H360Fd: May damage fertility.Suspected of damaging unborn child", "H360Df: May damage the unborn child.Suspected of damaging fertility", "H361: Suspected of damaging fertility or the unborn child", "H361f: Suspected of damaging fertility", "H361d: Suspected of damaging the unborn child", "H361fd: Suspected of damaging fertility. Suspected of damaging the unborn child.", "H362: May cause harm to breast-fed children", "H370: Causes damage to organs", "H371: May cause damage to organs", "H372: Causes damage to organs through prolonged or repeated exposure", "H373: Causes damage to organs through prolonged or repeated exposure", "H300+H310: Fatal if swallowed or in contact with skin", "H300+H330: Fatal if swallowed or if inhaled", "H310+H330: Fatal in contact with skin or if inhaled", "H300+H310+H330: Fatal if swallowed, in contact with skin or if inhaled", "H301+H311: Toxic if swallowed or in contact with skin", "H301+H331: Toxic if swallowed or if inhaled", "H311+H331: Toxic in contact with skin or if inhaled", "H301+H311+H331: Toxic if swallowed, in contact with skin or if inhaled", "H302+H312: Harmful if swallowed or in contact with skin", "H302+H332: Harmful if swallowed or if inhaled", "H312+H332: Harmful in contact with skin or if inhaled", "H302+H312+H332: Harmful if swallowed, in contact with skin or if inhaled", "H303+H313: May be harmful if swallowed or in contact with skin", "H303+H333: May be harmful if swallowed or if inhaled", "H313+H333: May be harmful in contact with skin or if inhaled", "H303+H313+H333: May be harmful if swallowed, in contact with skin or if inhaled", "H315+H320: Causes skin and eye irritation"] },
  "H-400": { title: "H-400 ENVIRONMENTAL HAZARDS", items: ["H400: Very toxic to aquatic life.", "H401: Toxic to aquatic life", "H402: Harmful to aquatic life", "H410: Very toxic to aquatic life with long lasting effects", "H411: Toxic to aquatic life with long lasting effects", "H412: Harmful to aquatic life with long lasting effects", "H413: May cause long lasting harmful eff ects to aquatic life", "H420: Harms public health and the environment by destroying ozone in the upper atmosphere", "ADDITIONAL HAZARD PHRASES", "EUH001 Explosive when dry", "EUH006 Explosive with or without contact with air", "EUH014 Reacts violently with water", "EUH018 In use may form flammable / explosive vapour-air mixture", "EUH019 May form explosive peroxides", "EUH029 Contact with water liberates toxic gas", "EUH031 Contact with acids liberates toxic gas", "EUH032 Contact with acids liberates very toxic gas", "EUH044 Risk of explosion if heated under confi nement", "EUH059 Hazardous to the ozone layer", "EUH066 Repeated exposure may cause skin dryness or cracking", "EUH070 Toxic by eye contact", "EUH071 Corrosive to the respiratory tract. Contains lead. Should not be used on surfaces liable to the chewed or sucked by children. Warning! Contains lead.", "EUH202 Cyanoacrylate. Danger. Bonds skin and eyes in seconds. Keep out of the reach of children", "EUH203 Contains chromium (VI). May produce an allergic reaction", "EHU204 Contains isocyanates. May produce an allergic reaction", "EUH205 Contains epoxy constituents. May produce an allergic reaction", "EUH206 Warning! Do not use together with other products. May release gangerous gases (chlorine)", "EUH207 Warning! Contains cadmium. Dangerous fumes are formed during use. See information supplied by the manufacturer", "EUH208 Contains <name of sensitising substance>. May produce an allergic reaction.Can become highly fl ammable in use. Can become flammable inuse", "EUH210 Safety data sheet available on request", "EUH401 To avoid risks to human health and the environment, comply with the instructionsfor use"] }
};

const P_STATEMENTS: Record<string, { title: string; items: string[] }> = {
  "P-100": { title: "P-100 GENERAL", items: ["P101: If medical advice is needed, have product container or label at hand.", "P102: Keep out of reach of children.", "P103: Read carefully and follow all instructions."] },
  "P-200": { title: "P-200 PREVENTION", items: ["P201: Obtain special instructions before use.", "P202: Do not handle until all safety precautions have been read and understood.", "P203: Obtain, read and follow all safety instructions before use.", "P210: Keep away from heat, hot surface, sparks, open flames and other ignition sources. No smoking.", "P211: Do not spray on an open flame or other ignition source.", "P212: Avoid heating under confinement or reduction of the desensitized agent.", "P220: Keep away from clothing and other combustible materials.", "P221: Take any precaution to avoid mixing with combustibles/...", "P222: Do not allow contact with air.", "P223: Do not allow contact with water.", "P230: Keep wetted with ...", "P231: Handle and store contents under inert gas/...", "P232: Protect from moisture.", "P233: Keep container tightly closed.", "P234: Keep only in original container.", "P235: Keep cool.", "P236: Keep only in original packaging; Division .. in the transport configuraion.", "P240: Ground/bond container and receiving equipment.", "P241: Use explosion-proof [electrical/ventilating/lighting/.../] equipment.", "P242: Use only non-sparking tools.", "P243: Take precautionary measures against static discharge.", "P244: Keep valves and fittings free from oil and grease.", "P250: Do not subject to grinding/shock/friction/...", "P251: Do not pierce or burn, even after use.", "P260: Do not breathe dust/fume/gas/mist/vapors/spray.", "P261: Avoid breathing dust/fume/gas/mist/vapors/spray.", "P262: Do not get in eyes, on skin, or on clothing.", "P263: Avoid contact during pregnancy/while nursing.", "P264: Wash hands [and ...] thoroughly after handling.", "P265: Do not touch eyes.", "P270: Do not eat, drink or smoke when using this product.", "P271: Use only outdoors or in a well-ventilated area.", "P272: Contaminated work clothing should not be allowed out of the workplace.", "P273: Avoid release to the environment.", "P280: Wear protective gloves/protective clothing/eye protection/face protection/hearing protection/...", "P281: Use personal protective equipment as required.", "P282: Wear cold insulating glovesand either face shield or eye protection.", "P283: Wear fire resistant or flame retardant clothing.", "P284: [In case of inadequate ventilation] Wear respiratory protection.", "P285: In case of inadequate ventilation wear respiratory protection.", "P231+P232: Handle and store contents under inert gas/... Protect from moisture.", "P264+P265: Wash hands [and ...] thoroughly after handling. Do not touch eyes.", "P235+P410: Keep cool. Protect from sunlight."] },
  "P-300": { title: "P-300 RESPONSES", items: ["P301: IF SWALLOWED:", "P302: IF ON SKIN:", "P303: IF ON SKIN (or hair):", "P304: IF INHALED:", "P305: IF IN EYES:", "P306: IF ON CLOTHING:", "P307: IF exposed:", "P308: IF exposed or concerned:", "P309: IF exposed or if you feel unwell", "P310: Immediately call a POISON CENTER or doctor/physician.", "P311: Call a POISON CENTER or doctor/...", "P312: Call a POISON CENTER or doctor/... if you feel unwell.", "P313: Get medical advice/attention.", "P314: Get medical advice/attention if you feel unwell.", "P315: Get immediate medical advice/attention.", "P316: Get emergency medical help immediately.", "P317: Get emergency medical help.", "P318: if exposed or concerned, get medical advice.", "P319: Get medical help if you feel unwell.", "P320: Specific treatment is urgent (see ... on this label).", "P321: Specific treatment (see ... on this label).", "P322: Specific measures (see ...on this label).", "P330: Rinse mouth.", "P331: Do NOT induce vomiting.", "P332: IF SKIN irritation occurs:", "P333: If skin irritation or rash occurs:", "P334: Immerse in cool water [or wrap in wet bandages].", "P335: Brush off loose particles from skin.", "P336: Thaw frosted parts with lukewarm water. Do not rub affected area.", "P337: If eye irritation persists:", "P338: Remove contact lenses, if present and easy to do. Continue rinsing.", "P340: Remove person to fresh air and keep comfortable for breathing.", "P341: If breathing is difficult, remove victim to fresh air and keep at rest in a position comfortable for breathing.", "P342: If experiencing respiratory symptoms:", "P350: Gently wash with plenty of soap and water.", "P351: Rinse cautiously with water for several minutes.", "P352: Wash with plenty of water/...", "P353: Rinse skin with water [or shower].", "P354: Immediately rinse with water for several minutes.", "P360: Rinse immediately contaminated clothing and skin with plenty of water before removing clothes.", "P361: Take off immediately all contaminated clothing.", "P362: Take off contaminated clothing.", "P363: Wash contaminated clothing before reuse.", "P364: And wash it before reuse.", "P370: In case of fire:", "P371: In case of major fire and large quantities:", "P372: Explosion risk.", "P373: DO NOT fight fire when fire reaches explosives.", "P374: Fight fire with normal precautions from a reasonable distance.", "P375: Fight fire remotely due to the risk of explorsion.", "P376: Stop leak if safe to do so.", "P377: Leaking gas fire: Do not extinguish, unless leak can be stopped safely.", "P378: Use ... to extinguish.", "P380: Evacuate area.", "P381: In case of leakage, eliminate all ignition sources.", "P390: Absorb spillage to prevent material damage.", "P391: Collect spillage.", "P301+P310: IF SWALLOWED: Immediately call a POISON CENTER/doctor/...", "P301+P312: IF SWALLOWED: call a POISON CENTER/doctor/... IF you feel unwell.", "P301+P316: IF SWALLOWED: Get emergency medical help immediately.", "P301+P317: IF SWALLOWED: Get medical help.", "P301+P330+P331: IF SWALLOWED: Rinse mouth. Do NOT induce vomiting.", "P302+P317: IF ON SKIN: Get medical help.", "P302+P334: IF ON SKIN: Immerse in cool water or wrap in wet bandages.", "P302+P335+P334: Brush off loose particles from skin. Immerse in cool water [or wrap in wet bandages].", "P302+P350: IF ON SKIN: Gently wash with plenty of soap and water.", "P302+P352: IF ON SKIN: wash with plenty of water/...", "P302+P361+P354: IF ON SKIN: Take off Immediately all contaminated clothing. Immediately rinse with water for several minutes.", "P303+P361+P353: IF ON SKIN (or hair): Take off Immediately all contaminated clothing. Rinse SKIN with water [or shower].", "P304+P312: IF INHALED: Call a POISON CENTER/doctor/... if you feel unwell.", "P304+P317: IF INHALED: Get medical help.", "P304+P340: IF INHALED: Remove person to fresh air and keep comfortable for breathing.", "P304+P341: IF INHALED: If breathing is difficult, remove victim to fresh air and keep at rest in a position comfortable for breathing.", "P305+P351+P338: IF IN EYES: Rinse cautiously with water for several minutes. Remove contact lenses if present and easy to do - continue rinsing.", "P305+P354+P338: IF IN EYES: Immediately rinse with water for several minutes. Remove contact lenses if present and easy to do. Continue rinsing.", "P306+P360: IF ON CLOTHING: Rinse Immediately contaminated CLOTHING and SKIN with plenty of water before removing clothes.", "P308+P316: IF exposed or concerned: Get emergency medical help immediately.", "P307+P311: IF exposed: call a POISON CENTER or doctor/physician.", "P308+P311: IF exposed or concerned: Call a POISON CENTER/doctor/...", "P308+P313: IF exposed or concerned: Get medical advice/attention.", "P309+P311: IF exposed or if you feel unwell: call a POISON CENTER or doctor/physician.", "P332+P313: IF SKIN irritation occurs: Get medical advice/attention.", "P332+P317: If skin irritation occurs: Get medical help.", "P333+P317: If skin irritation or rash occurs: Get medical help.", "P336+P317: Immediately thaw frosted parts with lukewarm water. Do not rub affected area. Get medical help.", "P337+P317: If eye irritation persists: Get medical help.", "P342+P316: If experiencing respiratory symptoms: Get emergence medical help immediately.", "P333+P313: IF SKIN irritation or rash occurs: Get medical advice/attention.", "P335+P334: Brush off loose particles from skin. Immerse in cool water/wrap in wet bandages.", "P337+P313: (Obsolete) IF eye irritation persists: Get medical advice/attention.", "P342+P311: (Obsolete) IF experiencing respiratory symptoms: Call a POISON CENTER/doctor/...", "P361+P364: Take off immediately all contaminated clothing and wash it before reuse.", "P362+P364: Take off contaminated clothing and wash it before reuse.", "P370+P376: in case of fire: Stop leak if safe to do so.", "P370+P378: In case of fire: Use ... to extinguish.", "P370+P380: In case of fire: Evacuate area.", "P370+P380+P375: In case of fire: Evacuate area. Fight fire remotely due to the risk of explosion.", "P371+P380+P375: In case of major fire and large quantities: Evacuate area. Fight fire remotely due to the risk of explosion.", "P370+P372+P380+P373: In case of fire: Explosion risk. Evacuate area. DO NOT fight fire when fire reaches explosives.", "P370+P380+P375[+P378]: In case of fire: Evacuate area. Fight fire remotely due to the risk of explosion. [Use...to extinguish].]"] },
  "P-400": { title: "P-400 STORAGE", items: ["P401: Store in accordance with ...", "P402: Store in a dry place.", "P403: Store in a well-ventilated place.", "P404: Store in a closed container.", "P405: Store locked up.", "P406: Store in corrosive resistant/... container with a resistant inner liner.", "P407: Maintain air gap between stacks or pallets.", "P410: Protect from sunlight.", "P411: Store at temperatures not exceeding ... °C/...°F.", "P412: Do not expose to temperatures exceeding 50 °C/ 122 °F.", "P413: Store bulk masses greater than ... kg/...lbs at temperatures not exceeding ... °C/...°F.", "P420: Store separately.", "P422: Store contents under ...", "P402+P404: Store in a dry place. Store in a closed container.", "P403+P233: Store in a well-ventilated place. Keep container tightly closed.", "P403+P235: Store in a well-ventilated place. Keep cool.", "P410+P403: Protect from sunlight. Store in a well-ventilated place.", "P410+P412: Protect from sunlight. Do not expose to temperatures exceeding 50 °C/122°F.", "P411+P235: Store at temperatures not exceeding ... °C/...°F. Keep cool."] },
  "P-500": { title: "P-500 DISPOSAL", items: ["P501: Dispose of contents/container to ...", "P502: Refer to manufacturer or supplier for information on recovery or recycling", "P503: Refer to manufacturer/supplier... for information on disposal/recovery/recycling."] }
};

const USE_TYPES: Record<string, string[]> = {
 "1.1": [
  "1.1.1 Spinning solution additives",
  "1.1.2 Spinning additives",
  "1.1.3 Spinning bath additives",
  "1.1.4 Preparation agents",
  "1.1.5 Lubricants",
  "1.1.6 Coning oils, warping and twisting oils",
  "1.1.7 Conditioning and stabilizing agents",
  "1.1.8 Other"
 ],
 "1.2": [
  "1.2.1 Fibre protecting agents in pretreatment",
  "1.2.2 Kierboiling/Scouring auxiliaries",
  "1.2.3 Bleaching auxiliaries",
  "1.2.4 Mercerising and causticizing auxiliaries",
  "1.2.5 Carbonizing assistants",
  "1.2.6 Sizing agents and sizing additives",
  "1.2.7 Desizing agents",
  "1.2.8 Hydrophilizing agents",
  "1.2.9 Enzymes",
  "1.2.10 Sequestering Agents",
  "1.2.11 Stabilizers",
  "1.2.12 Other pre-treatment auxiliaries"
 ],
 "1.3": [
  "1.3.1 Dyestuff solubilizing and hydrotropic agents",
  "1.3.2 Dispersing agents and protective colloids",
  "1.3.3 Dyeing wetting agents, dearation agents",
  "1.3.4 Levelling agents",
  "1.3.5 Carriers",
  "1.3.6 Crease-preventing agents",
  "1.3.7 Dyestuffs protecting agents, boil down protecting agents",
  "1.3.8 Padding Auxiliaries",
  "1.3.8.1 Anti-migration agents",
  "1.3.8.2 Anti-frosting auxiliaries",
  "1.3.8.3 Products increasing wet pick-up",
  "1.3.9 Fix accelarators for continuous dyeing and printing",
  "1.3.10 Aftertreatment agents for fastness improvement",
  "1.3.11 Bonding agent (binders) for pigment dyeing and printing",
  "1.3.12 Printing thickeners",
  "1.3.12.1 Native printing thickeners",
  "1.3.12.2 Synthetic printing thickeners",
  "1.3.13 Emulsifiers for gasoline printing (white spirit for oil-water emulsion printing)",
  "1.3.14 Agents to remove printing thickeners",
  "1.3.15 Printing and edge adhesives",
  "1.3.16 Oxidizing agents",
  "1.3.17 Reducing agents",
  "1.3.18 Discharging agents and discharging assistants",
  "1.3.19 Resistant agents",
  "1.3.20 Mordants",
  "1.3.21 Brightening and stripping agents",
  "1.3.22 Fibre-protective agents in dyeing",
  "1.3.23 pH-regulators, acid and alkali dispensers",
  "1.3.24 Adhesives",
  "1.3.25 Printing Pastes",
  "1.3.25.1 PVC based (Platisols) ready to use printing paste",
  "1.3.25.2 Water based ready to use printing paste",
  "1.3.25.3 Other pigment ready to use printing paste",
  "1.3.25.4 Silicone based printing paste",
  "1.3.25.5 Foam printing paste",
  "1.3.25.6 Multi component printing paste",
  "1.3.25.7 Other prining pastes",
  "1.3.26 Softening agents/ Plasticisers for printing",
  "1.3.27 Agents to reduce or deepen shade",
  "1.3.28 Anti-foaming agents for printing and coating",
  "1.3.29 Printing Oils",
  "1.3.30 Other dye auxiliaries",
  "1.3.31 Other printing auxiliaries",
  "1.3.32 Printing oils",
  "1.3.33 Anti Back Staining Agent"
 ],
 "1.4": [
  "1.4.1 Optical brighteners (fluorescent brighteners)",
  "1.4.2 Agents for the improvement of crease and shrink resistance",
  "1.4.3 Additives for non-creasing and non-shrinking finishes",
  "1.4.4 Catalysts for non-creasing and non-shrinking finishes",
  "1.4.5 Handle imparting agents",
  "1.4.6 Weighting agents",
  "1.4.7 Filling and stiffening agents",
  "1.4.8 Softening agents",
  "1.4.9 Anti-electrostatic agent",
  "1.4.10 Water, stain and oil repellents",
  "1.4.11 Fluorine free Water, stain and oil repellents",
  "1.4.14 Crosslinking agent for water repellents and coatings",
  "1.4.16 Soil release agents",
  "1.4.17 Soil Repellents",
  "1.4.18 Felting Agents",
  "1.4.19 Anti-felting agents",
  "1.4.20 Conditioning agents",
  "1.4.21 Lustering agents",
  "1.4.22 Delustering agents",
  "1.4.23 Non-slip, ladder-proof and anti-snag agents",
  "1.4.24 Flame retardants",
  "1.4.25 Anti-microbiotics",
  "1.4.26 Anti-microbiotics for Finishing",
  "1.4.27 Anti-microbiotics for Storage stability",
  "1.4.28 Anti-microbiotics for polymers",
  "1.4.29 Agents to protect textiles against damage caused by insects etc.",
  "1.4.30 Agents and additives to promote bonding of fibres and threads",
  "1.4.31 Coating agents as well as according additives",
  "1.4.32 Laminating agents as well as according additives",
  "1.4.33 UV Protection",
  "1.4.34 Coating agents and additives",
  "1.4.35 PU resin for solvent coating",
  "1.4.36 Silicone resin for solvent Coating",
  "1.4.37 Polymer based coating dispersions; water-based",
  "1.4.38 Crosslinker for solvent coating",
  "1.4.39 Accelerator for solvent coating",
  "1.4.40 Other finishing auxiliaries",
  "1.4.41 Finishing",
  "1.4.42 Storage Stability",
  "1.4.43 Fragrance Finish/Microencapsulated Fragrance Finish",
  "1.4.44 Anti Pilling Agents"
 ],
 "1.5": [
  "1.5.1 Wetting agents",
  "1.5.2 Anti-foaming agents (foam inhibitors)",
  "1.5.3 Detergents, dispersing and emulsifying agents",
  "1.5.4 Spotting agents",
  "1.5.5 Chelating agents",
  "1.5.6 Stabilizers"
 ],
 "1.6": [
  "1.6.1 Dry Cleaning Detergents",
  "1.6.1.1 Drycleaning auxiliaries",
  "1.6.2 Prespotting Agents",
  "1.6.3 Defoaming Agents for solvent application",
  "1.6.4 Resin Permanent",
  "1.6.5 Resin Thermoplastic",
  "1.6.6 Resin Thermosensible",
  "1.6.7 Soaping",
  "1.6.8 Other Auxiliaries",
  "1.6.9 Down and Feather agents",
  "1.6.10 Garment treatment agents"
 ],
 "1.7": [
  "1.7.1 Pigments",
  "1.7.2 Pigment dyes and pigment preparations",
  "1.7.3 Pigment printing pastes",
  "1.7.4 Pigment inks",
  "1.7.5 Reactive dye",
  "1.7.6 Reactive dye for cellulosics",
  "1.7.7 Reactive dye for polyamide",
  "1.7.8 Reactive dye for wool",
  "1.7.9 Reactive Inks",
  "1.7.10 Mordant dye",
  "1.7.11 Direct dye",
  "1.7.12 Disperse dye",
  "1.7.13 Disperse inks",
  "1.7.14 Basic dye (cationic dye)",
  "1.7.15 Acid dye",
  "1.7.16 Acid Inks",
  "1.7.17 Metal complex dyes (for WO/PA)",
  "1.7.18 Metal complex dyes 1:1",
  "1.7.19 Metal complex dyes 2:1",
  "1.7.20 Metal complex inks",
  "1.7.21 Vat dye",
  "1.7.22 Vat inks",
  "1.7.23 Sulphur dyes",
  "1.7.24 Dye Mixtures: Metal complex and disperse dye",
  "1.7.25 Dye mixtures: Metal complex, acid and reactive dye",
  "1.7.26 Dye mixtures: Disperse and acid dye",
  "1.7.27 Natural dyes",
  "1.7.28 Solvent dyes",
  "1.7.29  Azoic dyes",
  "1.7.30 Indigo Dyes"
 ],
 "1.8": [
  "1.8.1 Ancillaries",
  "1.8.2 Other Ancillaries"
 ],
 "1.9": [
  "1.9.1 Acids",
  "1.9.2 Salts",
  "1.9.3 Bases"
 ],
 "1.10": [
  "1.10.1 Photo Emulsion",
  "1.10.2 Sensitiser",
  "1.10.3 Screen Stripper/Remover",
  "1.10.4 De-greaser"
 ]
};

// ============================================================
// TYPES
// ============================================================
type SectionId = 'production' | 'commodity' | 'solvents' | 'others';
type Tier = 'FOUNDATIONAL' | 'PROGRESSIVE' | 'ASPIRATIONAL';
type FieldType =
  | 'text' | 'longtext' | 'number' | 'date' | 'yn' | 'level' | 'select' | 'combo'
  | 'hstat' | 'pstat' | 'calc';
type CellValue = string | string[];
type AlertState = 'na' | 'ok' | 'warn' | 'bad';
type ReportFormat = 'short' | 'detailed';

interface ChemRow {
  id: string;
  [key: string]: CellValue;
}

interface ColumnDef {
  key: string;
  label: string;
  tier: Tier;
  group: string;
  type: FieldType;
  width: number;
  options?: readonly string[];
  short?: boolean;
  calc?: 'usage' | 'sdsDays';
  stmt?: string; // statement group key, e.g. 'H-200' / 'P-300'
}

interface SectionDef {
  id: SectionId;
  tab: string;
  title: string;
  description: string;
  columns: ColumnDef[];
}

interface UnitMeta {
  facilityType: string;
  productionProcesses: string;
  chemicalResponsible: string;
  environmentResponsible: string;
  productionVolume: string;
  productionVolumeUnit: 'kg' | 'pcs';
  wastewaterVolume: string;
  reportingMonth: string;
  updatedOn: string;
}

interface ChemData {
  version: number;
  meta: UnitMeta;
  rows: Record<SectionId, ChemRow[]>;
}

interface RowStatus {
  chemDays: number | null;
  sdsElapsed: number | null;
  chem: AlertState;
  sds: AlertState;
  overall: AlertState;
  reasons: string[];
}

interface AlertItem {
  section: SectionId;
  sectionLabel: string;
  index: number;
  name: string;
  state: AlertState;
  reasons: string[];
}

export interface ChemicalInventoryFormProps {
  selectedUnit: string;
  selectedYear: string;
  /** Full unit name, e.g. UNIT_DIRECTORY[selectedUnit]. Falls back to unitDirectory[selectedUnit], then the unit code. */
  unitFullName?: string;
  unitDirectory?: Record<string, string>;
  userRole: string;
  restGet?: InventoryRestGet;
  restSet?: InventoryRestSet;
  /** Public URL of the Epyllion logo used on the print sheet (falls back to a text wordmark). */
  logoUrl?: string;
}

// ============================================================
// CONSTANTS
// ============================================================
const MODULE_ID = 'chemical';
const SDS_LIMIT_DAYS = 1095; // 3 years (ZDHC)
const WARN_WINDOW_DAYS = 60;
const DAY_MS = 86400000;
const READ_ONLY_ROLES = /^(viewer|view_only|readonly|read_only|read-only|auditor|guest)$/i;

const USE_CATEGORIES = [
  '1.1 Auxiliaries for fibres/yarns',
  '1.2 Pretreatment',
  '1.3 Dyeing & Printing',
  '1.4 Finishing',
  '1.5 Technical auxiliaries',
  '1.6 Other Auxiliaries',
  '1.7 Dyes & Pigments',
  '1.8 Ancillaries',
  '1.9 Base Chemicals',
  '1.10 Screen Printing',
] as const;

const APPLICATION_AREAS = [
  'Pretreatment', 'Dyeing', 'Printing', 'Finishing', 'Flame Retardant Finishing', 'Antimicrobial Finishing',
  'Water Repellent Finishing', 'UV Protective Finish', 'Oil and Water Repellent Finishing', 'Washing',
  'Garment Washing', 'Beamhouse', 'Tanning', 'Wet-end', 'Coating', 'Lamination', 'Coating / Lamination',
  'Bonding', 'Waterproofing', 'Glueing', 'Spot Cleaning', 'Drycleaning', 'Softening', 'Molding', 'Lasting',
  'Priming', 'Cementing', 'Polishing', 'Spinning', 'Maintenance / Utility', 'Wastewater Treatment',
] as const;

const ZDHC_LEVELS = ['Level 1', 'Level 2', 'Level 3', 'Not Registered', 'Expired'] as const;
const YES_NO_NA = ['Yes', 'No', 'NA'] as const;
const VIRGIN_OPTIONS = ['Virgin', 'Non-Virgin'] as const;
const SELLER_CLASSES = ['Class A', 'Class B', 'Class C'] as const;
const TEST_REPORT_OPTIONS = [
  'Yes', 'No', 'NA', 'Conducted by own initiative', 'Requested by buyer / brand', 'Supplied by manufacturer',
] as const;
const FACILITY_TYPES = [
  'Cut-to-pack', 'Knit Dyeing', 'Woven Dyeing', 'Garment Washing', 'Printing', 'Integrated Textile Mill',
  'Spinning', 'Sewing / Finishing', 'Other',
] as const;

const WIDTHS: Record<FieldType, number> = {
  text: 150, longtext: 210, number: 112, date: 132, yn: 92, level: 124, select: 160, combo: 190,
  hstat: 230, pstat: 230, calc: 118,
};

const TIER_ORDER: Tier[] = ['FOUNDATIONAL', 'PROGRESSIVE', 'ASPIRATIONAL'];
const TIER_STYLE: Record<Tier, { head: string; group: string; headCls: string; groupCls: string; chip: string }> = {
  FOUNDATIONAL: {
    head: '#0f766e', group: '#ccfbf1',
    headCls: 'bg-teal-700 text-white', groupCls: 'bg-teal-100 text-teal-900',
    chip: 'bg-teal-700 text-white border-teal-700',
  },
  PROGRESSIVE: {
    head: '#1d4ed8', group: '#dbeafe',
    headCls: 'bg-blue-700 text-white', groupCls: 'bg-blue-100 text-blue-900',
    chip: 'bg-blue-700 text-white border-blue-700',
  },
  ASPIRATIONAL: {
    head: '#6d28d9', group: '#ede9fe',
    headCls: 'bg-violet-700 text-white', groupCls: 'bg-violet-100 text-violet-900',
    chip: 'bg-violet-700 text-white border-violet-700',
  },
};

// ============================================================
// COLUMN DEFINITIONS (exact CIL 2.0 workbook architecture)
// ============================================================
type ColSpec = [key: string, label: string, type?: FieldType, extra?: Partial<ColumnDef>];

const build = (tier: Tier, group: string, specs: ColSpec[]): ColumnDef[] =>
  specs.map(([key, label, type = 'text', extra = {}]) => ({
    key, label, tier, group, type, width: WIDTHS[type], ...extra,
  }));

// ---- shared FOUNDATIONAL blocks ----
const massBalance = (): ColumnDef[] =>
  build('FOUNDATIONAL', 'Mass Balance', [
    ['start', 'Amount in stock at the start of the month (kg)', 'number', { short: true }],
    ['delivered', 'Amount delivered in the month (kg)', 'number', { short: true }],
    ['end', 'Amount in stock at the end of the month (kg)', 'number', { short: true }],
    ['usage', 'Monthly usage (kg)', 'calc', { calc: 'usage', short: true }],
  ]);

const traceability = (): ColumnDef[] =>
  build('FOUNDATIONAL', 'Traceability Information', [
    ['lot', 'Lot / Batch numbers'],
    ['storageLoc', 'Storage location', 'text', { short: true }],
    ['purchase', 'Purchase date', 'date', { short: true }],
    ['expiry', 'Expiry date', 'date', { short: true }],
  ]);

const sdsBlock = (): ColumnDef[] =>
  build('FOUNDATIONAL', 'SDS', [
    ['sdsAvail', 'SDS availability (Original)', 'yn', { short: true }],
    ['sdsIssue', 'Issue date of Safety Data Sheet (SDS)', 'date', { short: true }],
    ['sdsDays', 'SDS elapsed days', 'calc', { calc: 'sdsDays' }],
    ['sdsLocal', 'SDS availability (Local Language)', 'yn', { short: true }],
    ['sdsLocalDate', 'Last Update date of the local language SDS', 'date'],
  ]);

const labelBlock = (): ColumnDef[] =>
  build('FOUNDATIONAL', 'Label Info', [
    ['labelOrig', 'Original Label From Manufacturer', 'yn'],
    ['labelGhs', 'GHS Compliant Label', 'yn', { short: true }],
    ['labelLocal', 'Label in local language', 'yn'],
  ]);

const zdhcConformance = (): ColumnDef[] =>
  build('FOUNDATIONAL', 'ZDHC Conformance', [
    ['pid', 'ZDHC PID', 'text', { short: true }],
    ['level', 'ZDHC Conformance Level', 'level', { short: true }],
    ['zdhcExpiry', 'Expiration Date (ZDHC Conformance)', 'date'],
    ['certName', 'Name/type of certification'],
    ['certValid', 'Valid until', 'date'],
  ]);

// ---- shared PROGRESSIVE blocks ----
const hazardousIngredients = (): ColumnDef[] =>
  build('PROGRESSIVE', 'Information on Hazardous Ingredients (SDS Section 3)', [
    ['hazName', 'Name of hazardous substance', 'longtext'],
    ['hazCas', 'CAS number of hazardous substance'],
    ['hazPct', '% of hazardous substance reported in SDS'],
  ]);

const hStatements = (): ColumnDef[] =>
  build('PROGRESSIVE', 'Hazard information in SDS (H-statement)', [
    ['hPhys', 'Physical hazard (H-200)', 'hstat', { stmt: 'H-200' }],
    ['hHealth', 'Health hazard (H-300)', 'hstat', { stmt: 'H-300' }],
    ['hEnv', 'Environmental hazard (H-400)', 'hstat', { stmt: 'H-400' }],
  ]);

const pStatements = (): ColumnDef[] =>
  build('PROGRESSIVE', 'Precautions for identified hazards (P-statements)', [
    ['pGen', 'General (P-100)', 'pstat', { stmt: 'P-100' }],
    ['pPrev', 'Prevention (P-200)', 'pstat', { stmt: 'P-200' }],
    ['pResp', 'Responses (P-300)', 'pstat', { stmt: 'P-300' }],
    ['pStor', 'Storage (P-400)', 'pstat', { stmt: 'P-400' }],
    ['pDisp', 'Disposal (P-500)', 'pstat', { stmt: 'P-500' }],
  ]);

const ppeBlock = (): ColumnDef[] =>
  build('PROGRESSIVE', 'PPE', [
    ['ppeBody', 'Body Protection', 'longtext'],
    ['ppeEyes', 'Eyes & Face Protection', 'longtext'],
    ['ppeHands', 'Hands Protection', 'longtext'],
    ['ppeHearing', 'Hearing Protection', 'longtext'],
    ['ppeResp', 'Respiratory Protection', 'longtext'],
  ]);

const storageBlock = (): ColumnDef[] =>
  build('PROGRESSIVE', 'Storage', [
    ['storCond', 'Storage Condition', 'longtext'],
    ['nonCompat', 'Non-compatible materials', 'longtext'],
  ]);

const testingBlock = (): ColumnDef[] =>
  build('PROGRESSIVE', 'Testing', [
    ['qc', 'Quality check during receiving', 'longtext'],
    ['tpReport', 'Third party test report', 'combo', { options: TEST_REPORT_OPTIONS }],
    ['testLab', 'Name Of testing laboratory'],
    ['testDate', 'Date Of Testing', 'date'],
  ]);

const dataCompleteness = (): ColumnDef[] =>
  build('PROGRESSIVE', 'Data Completeness', [
    ['actionPlan', 'Action plan for obtaining the missing data', 'longtext'],
  ]);

const progressiveStandard = (): ColumnDef[] => [
  ...hStatements(), ...pStatements(), ...ppeBlock(), ...storageBlock(), ...testingBlock(), ...dataCompleteness(),
];

const commodityIdentifier = (nameLabel: string, casLabel: string, manufLabel: string, sellerLabel: string): ColumnDef[] =>
  build('FOUNDATIONAL', 'Product Identifier', [
    ['name', nameLabel, 'text', { short: true, width: 210 }],
    ['cas', casLabel, 'text', { short: true }],
    ['manufacturer', manufLabel, 'text', { short: true }],
    ['supplier', sellerLabel, 'text', { short: true }],
    ['appArea', 'Process step where the commodity chemical is used', 'combo', { options: APPLICATION_AREAS, short: true }],
  ]);

const certificationBlock = (): ColumnDef[] =>
  build('FOUNDATIONAL', 'Certification', [
    ['category', 'Category of Commodity Chemical (Virgin / Non-Virgin)', 'select', { options: VIRGIN_OPTIONS }],
    ['certName', 'Name/type of certification'],
    ['certValid', 'Valid until', 'date'],
    ['selfDecl', 'Self declaration obtained from CC Seller for ZDHC MRSL risks', 'yn'],
  ]);

// ---- SECTION A: Production Chemicals (SL No. + 65 columns) ----
const PRODUCTION_COLUMNS: ColumnDef[] = [
  ...build('FOUNDATIONAL', 'Product Identifier', [
    ['name', 'Formulation Name', 'text', { short: true, width: 210 }],
    ['colorIndex', 'Color Index'],
    ['manufacturer', 'Formulator Name (Manufacturer)', 'text', { short: true }],
    ['supplier', 'Chemical Supplier Name (Distributor/Agent/Trader)', 'text', { short: true }],
    ['useCategory', 'ZDHC Use category', 'combo', { options: USE_CATEGORIES, width: 220 }],
    ['useType', 'ZDHC Use Type', 'combo', { width: 240 }],
    ['appArea', 'Application area of the formulation', 'combo', { options: APPLICATION_AREAS, short: true }],
  ]),
  ...massBalance(),
  ...traceability(),
  ...sdsBlock(),
  ...labelBlock(),
  ...zdhcConformance(),
  ...hazardousIngredients(),
  ...progressiveStandard(),
  ...build('ASPIRATIONAL', 'Environmental Indicators', [
    ['cod', 'COD (mg O2/g)'],
    ['bod', 'BOD (mg O2/g)'],
    ['aox', 'AOX %'],
    ['biodeg', 'Inherent Biodegradability or Bioeliminability (%)'],
    ['bioelim', 'Bioeliminability'],
    ['lc50', 'LC50 / EC50 (Aquatic Toxicity) (mg/L)'],
  ]),
  ...build('ASPIRATIONAL', 'Toxicological Information', [
    ['ld50', 'Oral toxicity (LD50 value in mg/kg)'],
    ['skinEye', 'Skin/Eye damage'],
    ['cmr', 'CMR data'],
    ['stot', 'STOT data'],
  ]),
  ...build('ASPIRATIONAL', 'Phase-Out', [
    ['phaseOut', 'Phase-Out Required (replace with safer alternative)', 'yn'],
  ]),
  ...build('ASPIRATIONAL', 'Resource Efficiency Potential', [
    ['waterRed', 'Reduction in water usage', 'yn'],
    ['energyRed', 'Reduction in energy usage', 'yn'],
  ]),
  ...build('ASPIRATIONAL', 'Inditex Category', [
    ['inditex', 'The List By Inditex Category', 'text', { width: 190 }],
  ]),
];

// ---- SECTION B: Commodity Chemicals (SL No. + 49 columns) ----
const COMMODITY_COLUMNS: ColumnDef[] = [
  ...commodityIdentifier(
    'Commodity Chemical Name', 'Commodity Chemical CAS No.',
    'Commodity chemical manufacturer name', 'Commodity chemical seller name',
  ),
  ...massBalance(),
  ...traceability(),
  ...sdsBlock(),
  ...labelBlock(),
  ...certificationBlock(),
  ...progressiveStandard(),
  ...build('ASPIRATIONAL', 'ZDHC Info', [
    ['evalSeller', 'Evaluation of commodity chemical seller', 'yn'],
    ['sellerClass', 'Category of commodity seller (Class A / B / C)', 'select', { options: SELLER_CLASSES }],
    ['followUp', 'Follow-up actions', 'longtext'],
    ['deadline', 'Deadline to complete follow-up action', 'date'],
  ]),
];

// ---- SECTION C: Solvents (SL No. + 48 columns) ----
const SOLVENT_COLUMNS: ColumnDef[] = [
  ...commodityIdentifier(
    'Solvent Name', 'Solvent CAS No.', 'Manufacturer name', 'Commodity chemical seller name',
  ),
  ...massBalance(),
  ...traceability(),
  ...sdsBlock(),
  ...labelBlock(),
  ...certificationBlock(),
  ...progressiveStandard(),
  ...build('ASPIRATIONAL', 'ZDHC Info', [
    ['wasteRecovered', 'Waste solvent recovered (Yes/No)', 'yn'],
    ['phaseOutAction', 'Action to phase out and substitute if it is listed in ZDHC MRSL', 'longtext'],
    ['deadline', 'Deadline to complete follow-up action', 'date'],
  ]),
];

// ---- SECTION D: Others (SL No. + 51 columns) ----
const OTHERS_COLUMNS: ColumnDef[] = [
  ...build('FOUNDATIONAL', 'Product Identifier', [
    ['name', 'Name of the chemicals', 'text', { short: true, width: 210 }],
    ['manufacturer', 'Manufacturer Name', 'text', { short: true }],
    ['supplier', 'Chemical Supplier Name (Distributor/Agent/Trader)', 'text', { short: true }],
    ['appArea', 'Application area of the formulation', 'combo', { options: APPLICATION_AREAS, short: true }],
  ]),
  ...massBalance(),
  ...traceability(),
  ...sdsBlock(),
  ...labelBlock(),
  ...zdhcConformance(),
  ...hazardousIngredients(),
  ...progressiveStandard(),
  ...build('ASPIRATIONAL', 'ZDHC Info', [
    ['wasteRecovered', 'Waste chemical recovered', 'yn'],
    ['phaseOutAction', 'Action to phase out and substitute with ZDHC MRSL conformant product (if applicable)', 'longtext'],
    ['deadline', 'Deadline to complete follow-up action', 'date'],
  ]),
];

const SECTIONS: SectionDef[] = [
  {
    id: 'production', tab: 'A · Production Chemicals', title: 'Section A: Production Chemicals',
    description: 'Dyes, pigments, auxiliaries and formulations used in production (SL No. + 65 columns).',
    columns: PRODUCTION_COLUMNS,
  },
  {
    id: 'commodity', tab: 'B · Commodity Chemicals', title: 'Section B: Commodity Chemicals',
    description: 'Base chemicals (acids, alkalis, salts, etc.) with ZDHC list category, seller evaluation and follow-up (SL No. + 49 columns).',
    columns: COMMODITY_COLUMNS,
  },
  {
    id: 'solvents', tab: 'C · Solvents', title: 'Section C: Solvents',
    description: 'Organic solvents with waste-solvent recovery and phase-out / substitution actions (SL No. + 48 columns).',
    columns: SOLVENT_COLUMNS,
  },
  {
    id: 'others', tab: 'D · Others (Utility/Maintenance)', title: 'Section D: Others (Utility, Maintenance, Boiler/ETP, Spot Lifter, Laboratory, Pest Control)',
    description: 'Utility, floor cleaning, maintenance, boiler/ETP, spot lifter, laboratory, pest control, paints and free samples (SL No. + 51 columns).',
    columns: OTHERS_COLUMNS,
  },
];

const SECTION_IDS: SectionId[] = SECTIONS.map((s) => s.id);
const SECTION_BY_ID = SECTIONS.reduce((acc, s) => { acc[s.id] = s; return acc; }, {} as Record<SectionId, SectionDef>);

// ============================================================
// HELPERS
// ============================================================
let uidCounter = 0;
const uid = (): string => `r${Date.now().toString(36)}${(uidCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blankRow = (): ChemRow => ({ id: uid() });

const todayUtcMs = (): number => {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
};
const todayIso = (): string => {
  const n = new Date();
  const mm = String(n.getMonth() + 1).padStart(2, '0');
  const dd = String(n.getDate()).padStart(2, '0');
  return `${n.getFullYear()}-${mm}-${dd}`;
};

const emptyMeta = (): UnitMeta => ({
  facilityType: '', productionProcesses: '', chemicalResponsible: '', environmentResponsible: '',
  productionVolume: '', productionVolumeUnit: 'kg', wastewaterVolume: '', reportingMonth: '', updatedOn: '',
});

const emptyData = (): ChemData => ({
  version: 1,
  meta: emptyMeta(),
  rows: { production: [blankRow()], commodity: [blankRow()], solvents: [blankRow()], others: [blankRow()] },
});

const normalizeData = (payload: any): ChemData => {
  const base = emptyData();
  if (!payload || typeof payload !== 'object') return base;
  base.meta = { ...base.meta, ...(payload.meta || {}) };
  SECTION_IDS.forEach((sec) => {
    const arr = payload.rows?.[sec];
    base.rows[sec] = Array.isArray(arr) && arr.length > 0
      ? arr.map((r: any) => ({ ...r, id: r && r.id ? String(r.id) : uid() }))
      : [blankRow()];
  });
  return base;
};

const parseIso = (s: unknown): number | null => {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : t;
};

const fmtDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || '';
};

const fmtNum = (n: number): string => {
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/\.?0+$/, '');
};

const str = (v: CellValue | undefined): string => (typeof v === 'string' ? v : '');

const isNamed = (row: ChemRow): boolean => str(row.name).trim() !== '';

const hasData = (row: ChemRow): boolean =>
  Object.keys(row).some((k) => {
    if (k === 'id') return false;
    const v = row[k];
    return Array.isArray(v) ? v.length > 0 : String(v ?? '').trim() !== '';
  });

/** Monthly Usage (kg) = (Start Stock + Delivered Amount) - End Stock */
const calcUsage = (row: ChemRow): number | null => {
  const g = (k: string): number => {
    const raw = str(row[k]).trim();
    return raw === '' ? NaN : parseFloat(raw);
  };
  const s = g('start');
  const d = g('delivered');
  const e = g('end');
  if (Number.isNaN(s) && Number.isNaN(d) && Number.isNaN(e)) return null;
  const val = ((Number.isNaN(s) ? 0 : s) + (Number.isNaN(d) ? 0 : d)) - (Number.isNaN(e) ? 0 : e);
  return Math.round(val * 10000) / 10000;
};

/** Chemical expiry + SDS age evaluation (Green / Yellow / Red) */
const evalRow = (row: ChemRow, todayMs: number): RowStatus => {
  const exp = parseIso(row.expiry);
  const sdsDate = parseIso(row.sdsIssue);
  const chemDays = exp === null ? null : Math.round((exp - todayMs) / DAY_MS);
  const sdsElapsed = sdsDate === null ? null : Math.round((todayMs - sdsDate) / DAY_MS);
  const reasons: string[] = [];
  let chem: AlertState = 'na';
  let sds: AlertState = 'na';

  if (chemDays !== null) {
    if (chemDays <= 0) {
      chem = 'bad';
      reasons.push(chemDays === 0 ? 'Chemical expires today' : `Chemical expired ${-chemDays} day(s) ago`);
    } else if (chemDays <= WARN_WINDOW_DAYS) {
      chem = 'warn';
      reasons.push(`Chemical expires in ${chemDays} day(s)`);
    } else {
      chem = 'ok';
    }
  }
  if (sdsElapsed !== null) {
    if (sdsElapsed > SDS_LIMIT_DAYS) {
      sds = 'bad';
      reasons.push(`SDS is ${sdsElapsed} days old (over 3 years)`);
    } else if (sdsElapsed >= SDS_LIMIT_DAYS - WARN_WINDOW_DAYS) {
      sds = 'warn';
      reasons.push(`SDS 3-year renewal due in ${SDS_LIMIT_DAYS - sdsElapsed} day(s)`);
    } else {
      sds = 'ok';
    }
  }
  let overall: AlertState = 'na';
  if (chem === 'bad' || sds === 'bad') overall = 'bad';
  else if (chem === 'warn' || sds === 'warn') overall = 'warn';
  else if (chem === 'ok' || sds === 'ok') overall = 'ok';
  return { chemDays, sdsElapsed, chem, sds, overall, reasons };
};

const STATE_LABEL: Record<AlertState, string> = {
  na: 'No dates', ok: 'Valid / Normal', warn: 'Expiring Soon', bad: 'Expired / Overdue',
};

const statusText = (st: RowStatus): string =>
  st.overall === 'na' ? '' : `${STATE_LABEL[st.overall]}${st.reasons.length ? ` - ${st.reasons.join('; ')}` : ''}`;

const cellText = (col: ColumnDef, row: ChemRow, st: RowStatus): string => {
  if (col.calc === 'usage') {
    const u = calcUsage(row);
    return u === null ? '' : fmtNum(u);
  }
  if (col.calc === 'sdsDays') return st.sdsElapsed === null ? '' : String(st.sdsElapsed);
  const v = row[col.key];
  if (Array.isArray(v)) return v.join('; ');
  if (col.type === 'date') return fmtDate(v as string);
  return (v as string) ?? '';
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const stmtCode = (s: string): string => /^[HP]\d{3}[A-Za-z+]*/.exec(s)?.[0] ?? s;

// ============================================================
// SMALL UI ATOMS
// ============================================================
const cellBase =
  'w-full min-w-[85px] min-h-8 px-2.5 py-1 text-xs text-left text-slate-800 bg-transparent border-0 rounded-none focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-500 disabled:cursor-not-allowed disabled:text-slate-500';

const isLongTextColumn = (key: string) =>
  ['name', 'manufacturer', 'supplier', 'hazName', 'hazCas', 'hPhys', 'hHealth', 'hEnv',
    'pGen', 'pPrev', 'pResp', 'pStor', 'pDisp', 'ppeBody', 'ppeEyes', 'ppeHands',
    'ppeHearing', 'ppeResp', 'storCond', 'nonCompat'].includes(key);

const columnWidth = (column: ColumnDef): number => {
  if (['hPhys', 'hHealth', 'hEnv', 'pGen', 'pPrev', 'pResp', 'pStor', 'pDisp'].includes(column.key)) return 280;
  if (['name', 'hazName', 'storCond', 'nonCompat'].includes(column.key)) return 260;
  if (['manufacturer', 'supplier', 'hazCas', 'ppeBody', 'ppeEyes', 'ppeHands', 'ppeHearing', 'ppeResp'].includes(column.key)) return 240;
  return Math.max(column.width || 0, 96);
};

const BADGE_CLS: Record<AlertState, string> = {
  na: 'bg-slate-100 text-slate-500 border-slate-200',
  ok: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  warn: 'bg-amber-100 text-amber-900 border-amber-400',
  bad: 'text-white border-red-800',
};

const StatusBadge: React.FC<{ state: AlertState; title?: string }> = ({ state, title }) => (
  <span
    title={title}
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${BADGE_CLS[state]}`}
    style={state === 'bad' ? { backgroundColor: '#DC143C' } : undefined}
  >
    {state === 'bad' && <ShieldAlert size={11} />}
    {state === 'warn' && <AlertTriangle size={11} />}
    {state === 'ok' && <ShieldCheck size={11} />}
    {state === 'na' ? '—' : STATE_LABEL[state]}
  </span>
);

const LockedCell: React.FC<{ text: string; tone?: AlertState; title?: string }> = ({ text, tone = 'na', title }) => {
  const toneCls =
    tone === 'bad' ? 'text-red-800 font-bold' : tone === 'warn' ? 'text-amber-800 font-bold' : 'text-slate-700 font-semibold';
  return (
    <div
      title={title ?? 'Auto-calculated (locked)'}
      className={`flex items-center gap-1 h-8 px-1.5 text-[11px] bg-slate-100/80 cursor-not-allowed select-none ${toneCls}`}
    >
      <Lock size={10} className="text-slate-400 shrink-0" />
      <span className="truncate">{text}</span>
    </div>
  );
};

interface SelectOrCustomProps {
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  disabled?: boolean;
}

const CUSTOM_SENTINEL = '__custom__';

const SelectOrCustom: React.FC<SelectOrCustomProps> = ({ value, options, onChange, disabled }) => {
  const [forceCustom, setForceCustom] = useState(false);
  const inList = value === '' || options.includes(value);
  if (forceCustom || !inList) {
    return (
      <div className="flex items-center">
        <input
          className={cellBase}
          value={value}
          disabled={disabled}
          autoFocus={forceCustom && value === ''}
          placeholder="Type custom value"
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          disabled={disabled}
          title="Back to list"
          className="px-1.5 text-[11px] text-slate-500 hover:text-emerald-700 disabled:opacity-40"
          onClick={() => {
            setForceCustom(false);
            if (!inList) onChange('');
          }}
        >
          ↺
        </button>
      </div>
    );
  }
  return (
    <select
      className={cellBase}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        if (e.target.value === CUSTOM_SENTINEL) setForceCustom(true);
        else onChange(e.target.value);
      }}
    >
      <option value="">—</option>
      {options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
      <option value={CUSTOM_SENTINEL}>✎ Custom…</option>
    </select>
  );
};

interface StatementPickerProps {
  value: string[];
  onChange: (v: string[]) => void;
  family: 'H' | 'P';
  group: string;
  label: string;
  disabled?: boolean;
}

const StatementPicker: React.FC<StatementPickerProps> = ({ value, onChange, family, group, label, disabled }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'group' | 'all'>('group');
  const [custom, setCustom] = useState('');
  const [pos, setPos] = useState({ top: 0, left: 0, width: 400 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const catalogue = family === 'H' ? H_STATEMENTS : P_STATEMENTS;
  const groupItems = catalogue[group]?.items ?? [];
  const allItems = useMemo(() => Object.values(catalogue).flatMap((g) => g.items), [catalogue]);
  const customSelected = value.filter((v) => !allItems.includes(v));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = (e: Event) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const openPicker = () => {
    if (disabled) return;
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const width = Math.min(430, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom;
      const top = below < 360 ? Math.max(8, r.top - 352) : r.bottom + 2;
      setPos({ top, left, width });
    }
    setQuery('');
    setCustom('');
    setOpen(true);
  };

  const toggle = (item: string) =>
    onChange(value.includes(item) ? value.filter((v) => v !== item) : [...value, item]);

  const pool = scope === 'group' ? groupItems : allItems;
  const q = query.trim().toLowerCase();
  const shown = q ? pool.filter((i) => i.toLowerCase().includes(q)) : pool;

  const addCustom = () => {
    const c = custom.trim();
    if (c && !value.includes(c)) onChange([...value, c]);
    setCustom('');
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={openPicker}
        title={value.length ? value.join('\n') : `Select ${label}`}
        className="flex items-center justify-between gap-1 w-full h-8 px-1.5 text-left text-[11px] text-slate-800 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-500 disabled:cursor-not-allowed"
      >
        <span className="truncate">
          {value.length ? value.map(stmtCode).join(', ') : <span className="text-slate-400">Select…</span>}
        </span>
        {value.length > 0 && (
          <span className="shrink-0 px-1 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">{value.length}</span>
        )}
        <ChevronDown size={11} className="shrink-0 text-slate-400" />
      </button>
      {open && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 9999 }}
            className="bg-white border border-slate-300 rounded-lg shadow-2xl flex flex-col max-h-[350px]"
          >
            <div className="p-2 border-b border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold text-slate-700">{label} <span className="font-normal text-slate-400">({catalogue[group]?.title})</span></p>
                <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-700"><X size={14} /></button>
              </div>
              <div className="relative">
                <Search size={12} className="absolute left-2 top-2 text-slate-400" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${family}-statements (code or text)`}
                  className="w-full pl-7 pr-2 py-1.5 text-[11px] border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex items-center gap-1.5 text-[10px]">
                <button type="button" onClick={() => setScope('group')} className={`px-2 py-0.5 rounded-full border ${scope === 'group' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300'}`}>This group</button>
                <button type="button" onClick={() => setScope('all')} className={`px-2 py-0.5 rounded-full border ${scope === 'all' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300'}`}>All {family}-statements</button>
                <span className="flex-1" />
                <button type="button" onClick={() => onChange(['Nil'])} className="px-2 py-0.5 rounded border border-slate-300 text-slate-600 hover:bg-slate-50">Mark Nil</button>
                <button type="button" onClick={() => onChange([])} className="px-2 py-0.5 rounded border border-slate-300 text-slate-600 hover:bg-slate-50">Clear</button>
              </div>
            </div>
            <div className="overflow-y-auto flex-1 py-1">
              {customSelected.length > 0 && (
                <div className="px-2 pb-1 mb-1 border-b border-slate-100">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Custom entries</p>
                  {customSelected.map((c) => (
                    <label key={c} className="flex items-start gap-2 py-0.5 text-[11px] cursor-pointer">
                      <input type="checkbox" checked onChange={() => toggle(c)} className="mt-0.5" />
                      <span>{c}</span>
                    </label>
                  ))}
                </div>
              )}
              {shown.length === 0 && <p className="px-3 py-2 text-[11px] text-slate-400">No matching statements.</p>}
              {shown.map((item) => (
                <label key={item} className="flex items-start gap-2 px-2 py-0.5 text-[11px] cursor-pointer hover:bg-emerald-50">
                  <input type="checkbox" checked={value.includes(item)} onChange={() => toggle(item)} className="mt-0.5 shrink-0" />
                  <span><b>{stmtCode(item)}</b>{item.slice(stmtCode(item).length)}</span>
                </label>
              ))}
            </div>
            <div className="p-2 border-t border-slate-200 flex items-center gap-2">
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
                placeholder="Add custom statement…"
                className="flex-1 px-2 py-1 text-[11px] border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button type="button" onClick={addCustom} className="px-2 py-1 text-[11px] font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700">Add</button>
              <button type="button" onClick={() => setOpen(false)} className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 text-slate-700 hover:bg-slate-50">Done</button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

// ============================================================
// TABLE ROW
// ============================================================
interface RowViewProps {
  row: ChemRow;
  index: number;
  columns: ColumnDef[];
  readOnly: boolean;
  todayMs: number;
  onCell: (id: string, key: string, value: CellValue) => void;
  onRemove: (id: string) => void;
}

const STATE_CELL_BG: Record<AlertState, string> = {
  na: '', ok: '', warn: 'bg-amber-100', bad: 'bg-red-100',
};
const STATE_BORDER: Record<AlertState, string> = {
  na: '#cbd5e1', ok: '#10b981', warn: '#f59e0b', bad: '#DC143C',
};

const RowView = React.memo(function RowView({ row, index, columns, readOnly, todayMs, onCell, onRemove }: RowViewProps) {
  const st = evalRow(row, todayMs);
  const set = (key: string, v: CellValue) => onCell(row.id, key, v);

  const renderCell = (col: ColumnDef): React.ReactNode => {
    const raw = row[col.key];
    const v = typeof raw === 'string' ? raw : '';
    switch (col.type) {
      case 'calc': {
        if (col.calc === 'usage') {
          const u = calcUsage(row);
          if (u === null) return <LockedCell text="" title="Monthly Usage = (Start + Delivered) - End (locked)" />;
          return (
            <LockedCell
              text={fmtNum(u)}
              tone={u < 0 ? 'bad' : 'na'}
              title={u < 0 ? 'Check stock: end stock exceeds start stock + delivered' : 'Monthly Usage = (Start + Delivered) - End (locked)'}
            />
          );
        }
        return (
          <LockedCell
            text={st.sdsElapsed === null ? '' : `${st.sdsElapsed} d`}
            tone={st.sds}
            title="SDS elapsed days = Today - SDS issue date (locked). ZDHC limit: 1095 days (3 years)"
          />
        );
      }
      case 'number':
        return (
          <input
            type="number" min={0} step="any" data-numeric="true" data-decimals="2"
            className={cellBase} value={v} disabled={readOnly}
            onChange={(e) => set(col.key, e.target.value)}
          />
        );
      case 'date':
        return <input type="date" className={cellBase} value={v} disabled={readOnly} onChange={(e) => set(col.key, e.target.value)} />;
      case 'yn':
        return (
          <select className={cellBase} value={v} disabled={readOnly} onChange={(e) => set(col.key, e.target.value)}>
            <option value="">—</option>
            {YES_NO_NA.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        );
      case 'level':
        return (
          <select className={cellBase} value={v} disabled={readOnly} onChange={(e) => set(col.key, e.target.value)}>
            <option value="">—</option>
            {ZDHC_LEVELS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        );
      case 'select':
        return (
          <select className={cellBase} value={v} disabled={readOnly} onChange={(e) => set(col.key, e.target.value)}>
            <option value="">—</option>
            {(col.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        );
      case 'combo': {
        let options: readonly string[] = col.options ?? [];
        if (col.key === 'useType') {
          const code = /^(1\.\d+)/.exec(str(row.useCategory))?.[1];
          options = code ? USE_TYPES[code] ?? [] : Object.values(USE_TYPES).flat();
        }
        return <SelectOrCustom value={v} options={options} disabled={readOnly} onChange={(val) => set(col.key, val)} />;
      }
      case 'hstat':
      case 'pstat':
        return (
          <textarea
            rows={2}
            ref={(element) => {
              if (!element) return;
              element.style.height = 'auto';
              element.style.height = `${element.scrollHeight}px`;
            }}
            className={`${cellBase} resize-y whitespace-pre-wrap`}
            value={Array.isArray(raw) ? raw.join('\n') : v}
            disabled={readOnly}
            title={Array.isArray(raw) ? raw.join('\n') : v}
            onChange={(e) => set(col.key, e.target.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))}
            onInput={(e) => {
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
            }}
          />
        );
      case 'longtext':
      case 'text':
      default:
        if (isLongTextColumn(col.key) || col.type === 'longtext') {
          return (
            <textarea
              rows={2}
              ref={(element) => {
                if (!element) return;
                element.style.height = 'auto';
                element.style.height = `${element.scrollHeight}px`;
              }}
              className={`${cellBase} resize-y whitespace-pre-wrap`}
              value={v}
              disabled={readOnly}
              title={v}
              onChange={(e) => set(col.key, e.target.value)}
              onInput={(e) => {
                e.currentTarget.style.height = 'auto';
                e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
              }}
            />
          );
        }
        return (
          <input
            className={cellBase} value={v} disabled={readOnly} title={v}
            onChange={(e) => set(col.key, e.target.value)}
          />
        );
    }
  };

  const cellState = (col: ColumnDef): AlertState => {
    if (col.key === 'expiry') return st.chem;
    if (col.key === 'sdsIssue' || col.key === 'sdsDays') return st.sds;
    return 'na';
  };

  return (
    <tr className="hover:bg-slate-50/70">
      <td
        className="sticky left-0 z-10 bg-white border-b border-r border-slate-200 text-center align-middle justify-center items-center text-[11px] font-semibold text-slate-600"
        style={{ borderLeft: `4px solid ${STATE_BORDER[st.overall]}` }}
      >
        {index + 1}
      </td>
      {columns.map((col) => {
        const state = cellState(col);
        const sticky = col.key === 'name' ? 'sticky left-[72px] z-10 shadow-[2px_0_0_0_#e2e8f0] ' : '';
        return (
          <td
            key={col.key}
            className={`${sticky}${STATE_CELL_BG[state] || (col.key === 'name' ? 'bg-white' : '')} border-b border-r border-slate-200 p-0 align-middle text-center justify-center items-center`}
          >
            {renderCell(col)}
          </td>
        );
      })}
      <td className="border-b border-r border-slate-200 px-1.5 align-middle text-center justify-center items-center">
        <StatusBadge state={st.overall} title={st.reasons.join('\n')} />
      </td>
      <td className="border-b border-slate-200 text-center align-middle justify-center items-center">
        {!readOnly && (
          <button
            type="button"
            title="Delete this row"
            onClick={() => onRemove(row.id)}
            className="p-1 text-slate-400 hover:text-red-600"
          >
            <Trash2 size={13} />
          </button>
        )}
      </td>
    </tr>
  );
});

// ============================================================
// SECTION TABLE
// ============================================================
interface SectionTableProps {
  section: SectionDef;
  rows: ChemRow[];
  tiers: Record<Tier, boolean>;
  readOnly: boolean;
  todayMs: number;
  onCell: (section: SectionId, id: string, key: string, value: CellValue) => void;
  onAdd: (section: SectionId) => void;
  onRemove: (section: SectionId, id: string) => void;
}

interface Run { label: string; span: number; tier: Tier }

const makeRuns = (cols: ColumnDef[], pick: (c: ColumnDef) => string): Run[] => {
  const out: Run[] = [];
  cols.forEach((c) => {
    const label = pick(c);
    const last = out[out.length - 1];
    if (last && last.label === label && last.tier === c.tier) last.span += 1;
    else out.push({ label, span: 1, tier: c.tier });
  });
  return out;
};

const SectionTable: React.FC<SectionTableProps> = ({ section, rows, tiers, readOnly, todayMs, onCell, onAdd, onRemove }) => {
  const columns = useMemo(
    () => section.columns.filter((c) => c.key === 'name' || tiers[c.tier]),
    [section.columns, tiers],
  );
  const tierRuns = useMemo(() => makeRuns(columns, (c) => c.tier), [columns]);
  const groupRuns = useMemo(() => makeRuns(columns, (c) => c.group), [columns]);
  const totalWidth = 72 + columns.reduce((total, column) => total + columnWidth(column), 0) + 190 + 44;

  const handleCell = useCallback(
    (id: string, key: string, value: CellValue) => onCell(section.id, id, key, value),
    [onCell, section.id],
  );
  const handleRemove = useCallback((id: string) => onRemove(section.id, id), [onRemove, section.id]);

  return (
    <div>
      <div className="max-h-[68vh] overflow-auto border border-slate-300 rounded-lg bg-white">
        <table className="inventory-compact-table border-separate border-spacing-0 text-[11px]" style={{ width: totalWidth, tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: 72 }} />
            {columns.map((c) => <col key={c.key} style={{ width: columnWidth(c) }} />)}
            <col style={{ width: 190 }} />
            <col style={{ width: 44 }} />
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={3} className="sticky left-0 top-0 z-40 bg-slate-800 text-white border-b border-r border-slate-600 text-[10px] font-bold align-middle text-center justify-center items-center">SL No.</th>
              {tierRuns.map((r, i) => (
                <th
                  key={`t${i}`} colSpan={r.span}
                  className={`sticky z-30 h-7 border-b border-r border-white/30 text-[11px] font-extrabold tracking-widest align-middle text-center justify-center items-center ${TIER_STYLE[r.tier].headCls}`}
                  style={{ top: 0 }}
                >
                  {r.label}
                </th>
              ))}
              <th rowSpan={3} className="sticky top-0 z-30 bg-slate-800 text-white border-b border-r border-slate-600 text-[10px] font-bold align-middle text-center justify-center items-center">Expiry / SDS Alert Status</th>
              <th rowSpan={3} className="sticky top-0 z-30 bg-slate-800 text-white border-b border-slate-600 align-middle text-center justify-center items-center" />
            </tr>
            <tr>
              {groupRuns.map((r, i) => (
                <th
                  key={`g${i}`} colSpan={r.span}
                  className={`sticky z-30 h-7 border-b border-r border-slate-300 text-[10px] font-bold px-1 align-middle text-center justify-center items-center ${TIER_STYLE[r.tier].groupCls}`}
                  style={{ top: 28 }}
                >
                  {r.label}
                </th>
              ))}
            </tr>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`sticky z-30 top-[56px] bg-slate-50 text-slate-700 border-b-2 border-r border-slate-300 px-1 py-1 text-[10px] font-semibold leading-tight align-middle text-center justify-center items-center ${c.key === 'name' ? 'left-[72px] z-40 shadow-[2px_0_0_0_#e2e8f0]' : ''}`}
                  style={{ top: 56 }}
                >
                  {c.label}
                  {c.calc && <Lock size={9} className="inline ml-1 text-slate-400" />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <RowView
                key={row.id} row={row} index={i} columns={columns}
                readOnly={readOnly} todayMs={todayMs} onCell={handleCell} onRemove={handleRemove}
              />
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <button
          type="button"
          onClick={() => onAdd(section.id)}
          className="mt-3 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
        >
          <Plus size={14} /> Add Chemical Row
        </button>
      )}
    </div>
  );
};

// ============================================================
// EXPORT / PRINT BUILDERS
// ============================================================
interface ExportBlock {
  section: SectionDef;
  fmt: ReportFormat;
  columns: ColumnDef[];
  rows: ChemRow[];
}

const stateInline = (state: AlertState): string => {
  if (state === 'bad') return 'background:#fecdd3;color:#9f1239;font-weight:bold;';
  if (state === 'warn') return 'background:#fde68a;color:#92400e;font-weight:bold;';
  if (state === 'ok') return 'background:#d1fae5;color:#065f46;';
  return '';
};

const statusCellInline = (state: AlertState): string => {
  if (state === 'bad') return 'background:#DC143C;color:#ffffff;font-weight:bold;';
  if (state === 'warn') return 'background:#f59e0b;color:#111827;font-weight:bold;';
  if (state === 'ok') return 'background:#10b981;color:#ffffff;font-weight:bold;';
  return 'color:#6b7280;';
};

const blockTableHtml = (block: ExportBlock, todayMs: number, mode: 'print' | 'excel'): string => {
  const cols = block.columns;
  const tierRuns = makeRuns(cols, (c) => c.tier);
  const groupRuns = makeRuns(cols, (c) => c.group);
  const th = 'border:1px solid #64748b;padding:3px 4px;text-align:center;';

  let html = `<table class="cil ${block.fmt}" border="1" cellspacing="0" cellpadding="3"><thead>`;
  html += `<tr><th rowspan="3" style="${th}background:#1f2937;color:#fff;">SL No.</th>`;
  tierRuns.forEach((r) => {
    html += `<th colspan="${r.span}" style="${th}background:${TIER_STYLE[r.tier].head};color:#fff;letter-spacing:1px;">${esc(r.label)}</th>`;
  });
  html += `<th rowspan="3" style="${th}background:#1f2937;color:#fff;">Expiry / SDS Alert Status</th></tr>`;
  html += '<tr>';
  groupRuns.forEach((r) => {
    html += `<th colspan="${r.span}" style="${th}background:${TIER_STYLE[r.tier].group};color:#111827;">${esc(r.label)}</th>`;
  });
  html += '</tr><tr>';
  cols.forEach((c) => {
    html += `<th style="${th}background:#f1f5f9;color:#111827;">${esc(c.label)}</th>`;
  });
  html += '</tr></thead><tbody>';

  block.rows.forEach((row, i) => {
    const st = evalRow(row, todayMs);
    html += `<tr><td style="text-align:center;">${i + 1}</td>`;
    cols.forEach((c) => {
      let state: AlertState = 'na';
      if (c.key === 'expiry') state = st.chem;
      else if (c.key === 'sdsIssue' || c.key === 'sdsDays') state = st.sds;
      const asText = mode === 'excel' && c.type !== 'number' && c.type !== 'calc' ? "mso-number-format:'\\@';" : '';
      html += `<td style="${stateInline(state)}${asText}">${esc(cellText(c, row, st))}</td>`;
    });
    html += `<td style="${statusCellInline(st.overall)}">${esc(statusText(st) || '—')}</td></tr>`;
  });
  html += '</tbody></table>';
  return html;
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const ChemicalInventoryForm: React.FC<ChemicalInventoryFormProps> = ({
  selectedUnit,
  selectedYear,
  unitFullName,
  unitDirectory,
  userRole,
  restGet,
  restSet,
  logoUrl = '/epyllion-logo.png',
}) => {
  const storageKey = `chemical_inventory_${selectedUnit}_${selectedYear}`;
  const readOnly = READ_ONLY_ROLES.test((userRole || '').trim());
  const unitName = unitFullName || unitDirectory?.[selectedUnit] || selectedUnit;

  const [data, setData] = useState<ChemData>(() => emptyData());
  const [loadedKey, setLoadedKey] = useState('');
  const ready = loadedKey === storageKey;
  const [activeSection, setActiveSection] = useState<SectionId>('production');
  const [tiers, setTiers] = useState<Record<Tier, boolean>>({ FOUNDATIONAL: true, PROGRESSIVE: true, ASPIRATIONAL: true });
  const [todayMs, setTodayMs] = useState<number>(() => todayUtcMs());
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const [notice, setNotice] = useState('');
  const [exportSel, setExportSel] = useState<Record<SectionId, boolean>>({
    production: true, commodity: true, solvents: true, others: true,
  });
  const [exportFmt, setExportFmt] = useState<Record<SectionId, ReportFormat>>({
    production: 'short', commodity: 'short', solvents: 'short', others: 'short',
  });

  const restGetRef = useRef(restGet);
  restGetRef.current = restGet;
  const noticeTimer = useRef<number | undefined>(undefined);
  const { gridHandlers, gridError } = useInventoryGrid();

  // ---- load per unit + year ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const payload = await loadInventoryPayload({
        unit: selectedUnit, year: selectedYear, moduleId: MODULE_ID, storageKey, restGet: restGetRef.current,
      });
      if (cancelled) return;
      setData(normalizeData(payload));
      setLoadedKey(storageKey);
    })();
    return () => { cancelled = true; };
  }, [selectedUnit, selectedYear, storageKey]);

  // ---- auto-save to inventory_data/${unit}_${year}_chemical + localStorage ----
  const { status, error, saveNow } = useHybridAutoSave({
    unit: selectedUnit, year: selectedYear, moduleId: MODULE_ID, storageKey,
    payload: data, restGet, restSet, enabled: !readOnly, ready,
  });
  const [manualSaveState, setManualSaveState] = useState<{ savedAt: string; error: string; saving: boolean }>({
    savedAt: '', error: '', saving: false,
  });
  const saveChemicalInventory = useCallback(async () => {
    if (!ready || readOnly) return false;
    setManualSaveState(current => ({ ...current, error: '', saving: true }));
    try {
      const saved = await saveNow();
      if (!saved) throw new Error('The local draft or Firestore save did not complete.');
      setManualSaveState({ savedAt: new Date().toLocaleString(), error: '', saving: false });
      return true;
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : String(saveError);
      setManualSaveState(current => ({ ...current, error: message, saving: false }));
      return false;
    }
  }, [ready, readOnly, saveNow]);

  // ---- keep "today" fresh across midnight ----
  useEffect(() => {
    const t = window.setInterval(() => setTodayMs(todayUtcMs()), 600000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current !== undefined) window.clearTimeout(noticeTimer.current);
  }, []);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current !== undefined) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 6000);
  }, []);

  // ---- state mutators ----
  const setMeta = useCallback((patch: Partial<UnitMeta>) => {
    setData((prev) => ({ ...prev, meta: { ...prev.meta, ...patch, updatedOn: todayIso() } }));
  }, []);

  const setCell = useCallback((section: SectionId, id: string, key: string, value: CellValue) => {
    setData((prev) => ({
      ...prev,
      meta: { ...prev.meta, updatedOn: todayIso() },
      rows: {
        ...prev.rows,
        [section]: prev.rows[section].map((r) => {
          if (r.id !== id) return r;
          const next: ChemRow = { ...r, [key]: value };
          if (key === 'useCategory') next.useType = '';
          return next;
        }),
      },
    }));
  }, []);

  const addRow = useCallback((section: SectionId) => {
    setData((prev) => ({
      ...prev,
      meta: { ...prev.meta, updatedOn: todayIso() },
      rows: { ...prev.rows, [section]: [...prev.rows[section], blankRow()] },
    }));
  }, []);

  const removeRow = useCallback((section: SectionId, id: string) => {
    if (typeof window !== 'undefined' && !window.confirm('Delete this chemical row?')) return;
    setData((prev) => {
      const remaining = prev.rows[section].filter((r) => r.id !== id);
      return {
        ...prev,
        meta: { ...prev.meta, updatedOn: todayIso() },
        rows: { ...prev.rows, [section]: remaining.length ? remaining : [blankRow()] },
      };
    });
  }, []);

  // ---- live, locked summary + alerts ----
  const summary = useMemo(() => {
    const counts: Record<SectionId, number> = { production: 0, commodity: 0, solvents: 0, others: 0 };
    let l1 = 0; let l2 = 0; let l3 = 0; let zdhcScope = 0;
    const bad: AlertItem[] = [];
    const warn: AlertItem[] = [];
    SECTIONS.forEach((sec) => {
      data.rows[sec.id].forEach((row, index) => {
        const named = isNamed(row);
        if (named) {
          counts[sec.id] += 1;
          if (sec.id === 'production' || sec.id === 'others') {
            zdhcScope += 1;
            const lv = str(row.level);
            if (lv === 'Level 1') l1 += 1;
            else if (lv === 'Level 2') l2 += 1;
            else if (lv === 'Level 3') l3 += 1;
          }
        }
        const st = evalRow(row, todayMs);
        if (st.overall === 'bad' || st.overall === 'warn') {
          const item: AlertItem = {
            section: sec.id, sectionLabel: sec.tab, index,
            name: str(row.name).trim() || `Row ${index + 1} (unnamed)`,
            state: st.overall, reasons: st.reasons,
          };
          (st.overall === 'bad' ? bad : warn).push(item);
        }
      });
    });
    const total = counts.production + counts.commodity + counts.solvents + counts.others;
    const compliant = l1 + l2 + l3;
    return { counts, total, l1, l2, l3, compliant, pending: Math.max(0, zdhcScope - compliant), zdhcScope, bad, warn };
  }, [data.rows, todayMs]);

  const pct = (n: number, d: number): string => (d > 0 ? `${Math.round((n / d) * 100)}%` : '0%');

  // ---- export / print ----
  const buildBlocks = (): ExportBlock[] =>
    SECTIONS.filter((s) => exportSel[s.id]).map((s) => {
      const fmt = exportFmt[s.id];
      const filled = data.rows[s.id].filter(hasData);
      return {
        section: s,
        fmt,
        columns: fmt === 'short' ? s.columns.filter((c) => c.short) : s.columns,
        rows: filled.length ? filled : [blankRow()],
      };
    });

  const metaPairs = (): Array<[string, string]> => [
    ['Unit Name', unitName],
    ['Facility Type', data.meta.facilityType],
    ['Production Processes', data.meta.productionProcesses],
    ['Chemical Responsible', data.meta.chemicalResponsible],
    ['Environment Responsible', data.meta.environmentResponsible],
    ['Production Volume', data.meta.productionVolume ? `${data.meta.productionVolume} ${data.meta.productionVolumeUnit}` : ''],
    ['Wastewater Volume (m³)', data.meta.wastewaterVolume],
    ['Reporting Month', data.meta.reportingMonth],
    ['Reporting Year', String(selectedYear)],
    ['Last Updated', fmtDate(data.meta.updatedOn)],
  ];

  const summaryLine = (): string =>
    `Total: ${summary.total} | Production: ${summary.counts.production} | Commodity: ${summary.counts.commodity} | Solvents: ${summary.counts.solvents} | Others: ${summary.counts.others} | ZDHC L1/L2/L3: ${summary.l1}/${summary.l2}/${summary.l3} | Compliant: ${summary.compliant} | Non-registered: ${summary.pending} | Expiring soon: ${summary.warn.length} | Expired/Outdated SDS: ${summary.bad.length}`;

  const buildDocument = (blocks: ExportBlock[], mode: 'print' | 'excel'): string => {
    const anyDetailed = blocks.some((b) => b.fmt === 'detailed');
    const printedOn = fmtDate(todayIso());
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const logoSrc = /^https?:|^data:/i.test(logoUrl) ? logoUrl : `${origin}${logoUrl.startsWith('/') ? '' : '/'}${logoUrl}`;

    const sectionsHtml = blocks
      .map((b, i) => `
        <div class="section" ${i > 0 ? 'style="page-break-before:always;"' : ''}>
          <div class="sec-title">${esc(b.section.title)}
            <span class="fmt">${b.fmt === 'short' ? 'SHORT FORM (AUDIT SUMMARY)' : 'DETAILED FULL FORM (COMPLETE CIL 2.0)'}</span>
          </div>
          ${blockTableHtml(b, todayMs, mode)}
        </div>`)
      .join('');

    const signatures = ['Prepared By', 'Checked By', 'Approved By']
      .map((who) => `
        <td class="sig">
          <div class="sig-h">${who}</div>
          <div class="sig-l">Name:</div>
          <div class="sig-l">Designation:</div>
          <div class="sig-l">Signature:</div>
          <div class="sig-l">Date:</div>
        </td>`)
      .join('');

    const logoBlock = mode === 'print'
      ? `<div class="logo">
           <img src="${esc(logoSrc)}" alt="Epyllion Group" style="max-height:48px;max-width:170px;" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
           <div class="wm" style="display:none;">EPYLLION<small>GROUP</small></div>
         </div>`
      : `<div class="wm" style="display:block;">EPYLLION GROUP</div>`;

    const css = `
      @page { size: ${anyDetailed ? 'A3' : 'A4'} landscape; margin: 8mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color:#111827; margin:0; padding:8px; font-size:9px; }
      .head { width:100%; border-collapse:collapse; margin-bottom:6px; }
      .head td { vertical-align:middle; }
      .logo { min-width:150px; }
      .wm { font-size:22px; font-weight:900; letter-spacing:3px; color:#0f766e; line-height:1; }
      .wm small { display:block; font-size:9px; letter-spacing:6px; color:#475569; margin-top:2px; }
      .title { text-align:center; }
      .title h1 { margin:0; font-size:16px; letter-spacing:1px; }
      .title p { margin:2px 0 0; font-size:9px; color:#475569; }
      .right { text-align:right; font-size:9px; color:#334155; }
      table.meta { border-collapse:collapse; width:100%; margin:6px 0; }
      table.meta td { border:1px solid #94a3b8; padding:3px 6px; font-size:9px; }
      td.mk { background:#f1f5f9; font-weight:bold; width:14%; }
      td.mv { width:19%; }
      .sumline { margin:4px 0 8px; padding:4px 6px; border:1px solid #cbd5e1; background:#f8fafc; font-size:9px; }
      .sec-title { font-size:12px; font-weight:bold; margin:8px 0 4px; padding:4px 6px; background:#0f172a; color:#fff; }
      .sec-title .fmt { float:right; font-size:9px; font-weight:normal; color:#a7f3d0; }
      table.cil { border-collapse:collapse; width:100%; }
      table.cil th, table.cil td { border:1px solid #64748b; padding:2px 3px; vertical-align:top; word-wrap:break-word; }
      table.cil.short th, table.cil.short td { font-size:8.5px; }
      table.cil.detailed th, table.cil.detailed td { font-size:6.5px; }
      thead { display: table-header-group; }
      tr { page-break-inside: avoid; }
      table.sigs { width:100%; border-collapse:collapse; margin-top:18px; page-break-inside:avoid; }
      td.sig { border:1px solid #64748b; width:33.33%; padding:6px 8px; height:90px; vertical-align:top; }
      .sig-h { font-weight:bold; font-size:10px; margin-bottom:8px; text-transform:uppercase; }
      .sig-l { font-size:9px; margin-bottom:9px; border-bottom:1px dotted #94a3b8; padding-bottom:2px; }
      .legend { margin-top:6px; font-size:8px; color:#475569; }
    `;

    const header = `
      <table class="head"><tr>
        <td style="width:25%;">${logoBlock}</td>
        <td class="title">
          <h1>CHEMICAL INVENTORY LIST (CIL 2.0)</h1>
          <p>${esc(unitName)} · Epyllion Group · ZDHC CMSIG · ZDHC MRSL V3.1 · Higg FEM 4.0</p>
        </td>
        <td class="right" style="width:25%;">Year: <b>${esc(String(selectedYear))}</b><br/>Generated: ${printedOn}</td>
      </tr></table>
      <table class="meta">${(() => {
        const pairs = metaPairs();
        let rowsHtml = '';
        for (let i = 0; i < pairs.length; i += 3) {
          rowsHtml += '<tr>' + pairs.slice(i, i + 3).map(([k, v]) => `<td class="mk">${esc(k)}</td><td class="mv">${esc(v) || '&nbsp;'}</td>`).join('') + '</tr>';
        }
        return rowsHtml;
      })()}</table>
      <div class="sumline">${esc(summaryLine())}</div>`;

    const legend = `<div class="legend">Status legend — Green: valid (chemical expiry &gt; 60 days and SDS &lt; 3 years) · Yellow: expiring soon (1–60 days, or SDS within 60 days of 3-year renewal) · Red: expired / overdue (expiry ≤ 0 days or SDS older than 1095 days).</div>`;
    const footer = `${legend}<table class="sigs"><tr>${signatures}</tr></table>`;

    if (mode === 'excel') {
      return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"/>
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>CIL 2.0</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
<style>${css}</style></head><body>${header}${sectionsHtml.replace(/page-break-before:always;/g, '')}<br/>${footer}</body></html>`;
    }
    return `<!doctype html><html><head><meta charset="utf-8"/><title>CIL 2.0 - ${esc(unitName)} - ${esc(String(selectedYear))}</title><style>${css}</style></head><body>${header}${sectionsHtml}${footer}</body></html>`;
  };

  const handlePrint = () => {
    const blocks = buildBlocks();
    if (!blocks.length) { flash('Select at least one section to print.'); return; }
    const w = window.open('', '_blank', 'width=1300,height=850');
    if (!w) { flash('Pop-up blocked. Please allow pop-ups to print / save as PDF.'); return; }
    w.document.open();
    w.document.write(buildDocument(blocks, 'print'));
    w.document.close();
    w.focus();
    window.setTimeout(() => { try { w.print(); } catch { /* user closed window */ } }, 700);
  };

  const handleExcel = () => {
    const blocks = buildBlocks();
    if (!blocks.length) { flash('Select at least one section to export.'); return; }
    const html = buildDocument(blocks, 'excel');
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const formats = new Set(blocks.map((b) => b.fmt));
    const tag = formats.size > 1 ? 'Mixed' : blocks[0].fmt === 'short' ? 'Short' : 'Detailed';
    const safeUnit = String(selectedUnit).replace(/[^A-Za-z0-9_-]+/g, '_');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Epyllion_CIL_2_0_${safeUnit}_${selectedYear}_${tag}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const applyAllFormat = (fmt: ReportFormat) =>
    setExportFmt({ production: fmt, commodity: fmt, solvents: fmt, others: fmt });

  const activeDef = SECTION_BY_ID[activeSection];
  const alertsToShow = (list: AlertItem[]) => (showAllAlerts ? list : list.slice(0, 6));

  // ============================================================
  // RENDER
  // ============================================================
  const metaInput = 'w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-500';
  const metaLabel = 'block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1';

  const StatCard: React.FC<{ label: string; value: number | string; sub?: string; tone?: 'default' | 'warn' | 'bad' | 'good' | 'big' }> = ({ label, value, sub, tone = 'default' }) => {
    const toneCls =
      tone === 'bad' ? 'border-red-300 bg-red-50' :
      tone === 'warn' ? 'border-amber-300 bg-amber-50' :
      tone === 'good' ? 'border-emerald-300 bg-emerald-50' :
      tone === 'big' ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white';
    const valCls =
      tone === 'bad' ? 'text-red-700' : tone === 'warn' ? 'text-amber-700' :
      tone === 'good' ? 'text-emerald-700' : tone === 'big' ? 'text-white' : 'text-slate-800';
    const labCls = tone === 'big' ? 'text-slate-300' : 'text-slate-500';
    return (
      <div className={`rounded-xl border p-3 shadow-sm ${toneCls}`}>
        <div className="flex items-center justify-between">
          <p className={`text-[10px] font-bold uppercase tracking-wide leading-tight ${labCls}`}>{label}</p>
          <Lock size={10} className={tone === 'big' ? 'text-slate-400' : 'text-slate-300'} />
        </div>
        <p className={`text-2xl font-extrabold mt-1 ${valCls}`}>{value}</p>
        {sub && <p className={`text-[10px] mt-0.5 ${labCls}`}>{sub}</p>}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* ===== HEADER ===== */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0 border border-emerald-100">
              <Beaker className="text-emerald-600" size={24} />
            </div>
            <div>
              <p className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wide">Inventory Management · Chemical Inventory & ZDHC</p>
              <h2 className="text-xl font-bold text-gray-800">Epyllion Group Chemical Inventory List (CIL 2.0)</h2>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {['ZDHC CMSIG', 'ZDHC MRSL V3.1', 'Higg FEM 4.0'].map((b) => (
                  <span key={b} className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-[10px] font-bold">{b}</span>
                ))}
                {readOnly && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold">READ-ONLY ({userRole})</span>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
              <p className="text-[10px] text-gray-500 uppercase font-semibold leading-tight">Unit</p>
              <p className="text-sm font-bold text-gray-800 leading-tight">{selectedUnit}</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
              <p className="text-[10px] text-gray-500 uppercase font-semibold leading-tight">Year</p>
              <p className="text-sm font-bold text-gray-800 leading-tight">{selectedYear}</p>
            </div>
            <div className="min-w-[170px]">
              <InventorySaveStatus status={status} error={error} gridError={gridError} />
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => { void saveChemicalInventory(); }}
                  disabled={!ready || manualSaveState.saving}
                  className="mt-2 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Save size={14} /> Save Chemical Inventory
                </button>
              )}
              {manualSaveState.savedAt && <span className="mt-1 block text-[10px] font-semibold text-emerald-700"><CheckCircle2 size={12} className="mr-1 inline" />Saved to Cloud! {manualSaveState.savedAt}</span>}
              {manualSaveState.error && <span role="alert" className="mt-1 block text-[10px] font-semibold text-red-600">{manualSaveState.error}</span>}
            </div>
          </div>
        </div>
        {!ready && <p className="mt-3 text-xs text-slate-500">Loading saved chemical data for {selectedUnit} · {selectedYear}…</p>}
        {notice && <p className="mt-3 text-xs font-semibold text-amber-700">{notice}</p>}
      </div>

      {/* ===== EXPIRY ALERT BANNERS ===== */}
      {summary.bad.length > 0 && (
        <div className="rounded-xl border-2 p-4" style={{ borderColor: '#DC143C', backgroundColor: '#fff1f2' }}>
          <div className="flex items-center gap-2 mb-2">
            <ShieldAlert size={18} style={{ color: '#DC143C' }} />
            <p className="text-sm font-extrabold" style={{ color: '#9f1239' }}>
              {summary.bad.length} chemical(s) EXPIRED / SDS outdated (over 3 years) — immediate action required
            </p>
          </div>
          <ul className="grid md:grid-cols-2 gap-x-6 gap-y-1">
            {alertsToShow(summary.bad).map((a) => (
              <li key={`${a.section}-${a.index}`} className="text-xs text-red-900">
                <button type="button" className="font-bold underline decoration-dotted" onClick={() => setActiveSection(a.section)}>
                  {a.name}
                </button>{' '}
                <span className="text-red-700">[{a.sectionLabel}, row {a.index + 1}]</span> — {a.reasons.join('; ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.warn.length > 0 && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle size={18} className="text-amber-600" />
            <p className="text-sm font-extrabold text-amber-900">
              {summary.warn.length} chemical(s) EXPIRING SOON (within 60 days) or SDS nearing 3-year renewal
            </p>
          </div>
          <ul className="grid md:grid-cols-2 gap-x-6 gap-y-1">
            {alertsToShow(summary.warn).map((a) => (
              <li key={`${a.section}-${a.index}`} className="text-xs text-amber-900">
                <button type="button" className="font-bold underline decoration-dotted" onClick={() => setActiveSection(a.section)}>
                  {a.name}
                </button>{' '}
                <span className="text-amber-700">[{a.sectionLabel}, row {a.index + 1}]</span> — {a.reasons.join('; ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(summary.bad.length > 6 || summary.warn.length > 6) && (
        <button type="button" onClick={() => setShowAllAlerts((s) => !s)} className="text-xs font-semibold text-slate-600 underline">
          {showAllAlerts ? 'Show fewer alerts' : 'Show all alerts'}
        </button>
      )}

      {/* ===== UNIT METADATA ===== */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <h3 className="text-sm font-bold text-slate-800 mb-3">Unit Metadata</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className={metaLabel}>Production Unit Name (auto)</label>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-100 text-slate-700 font-semibold">
              <Lock size={11} className="text-slate-400 shrink-0" /><span className="truncate">{unitName}</span>
            </div>
          </div>
          <div>
            <label className={metaLabel}>Facility Type</label>
            <div className="border border-slate-300 rounded-md bg-white">
              <SelectOrCustom
                value={data.meta.facilityType} options={FACILITY_TYPES} disabled={readOnly}
                onChange={(v) => setMeta({ facilityType: v })}
              />
            </div>
          </div>
          <div>
            <label className={metaLabel}>Production Processes</label>
            <input className={metaInput} disabled={readOnly} value={data.meta.productionProcesses} placeholder="e.g. Cutting, Sewing, Finishing" onChange={(e) => setMeta({ productionProcesses: e.target.value })} />
          </div>
          <div>
            <label className={metaLabel}>Reporting Month</label>
            <input type="month" className={metaInput} disabled={readOnly} value={data.meta.reportingMonth} onChange={(e) => setMeta({ reportingMonth: e.target.value })} />
          </div>
          <div>
            <label className={metaLabel}>Chemical Responsible</label>
            <input className={metaInput} disabled={readOnly} value={data.meta.chemicalResponsible} onChange={(e) => setMeta({ chemicalResponsible: e.target.value })} />
          </div>
          <div>
            <label className={metaLabel}>Environment Responsible</label>
            <input className={metaInput} disabled={readOnly} value={data.meta.environmentResponsible} onChange={(e) => setMeta({ environmentResponsible: e.target.value })} />
          </div>
          <div>
            <label className={metaLabel}>Production Volume (kg/pcs)</label>
            <div className="flex gap-1.5">
              <input type="number" min={0} step="any" className={metaInput} disabled={readOnly} value={data.meta.productionVolume} onChange={(e) => setMeta({ productionVolume: e.target.value })} />
              <select className="px-1.5 text-xs border border-slate-300 rounded-md bg-white" disabled={readOnly} value={data.meta.productionVolumeUnit} onChange={(e) => setMeta({ productionVolumeUnit: e.target.value === 'pcs' ? 'pcs' : 'kg' })}>
                <option value="kg">kg</option>
                <option value="pcs">pcs</option>
              </select>
            </div>
          </div>
          <div>
            <label className={metaLabel}>Wastewater Volume (m³)</label>
            <input type="number" min={0} step="any" className={metaInput} disabled={readOnly} value={data.meta.wastewaterVolume} onChange={(e) => setMeta({ wastewaterVolume: e.target.value })} />
          </div>
          <div>
            <label className={metaLabel}>Last Updated Date (auto)</label>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-100 text-slate-700 font-semibold">
              <Lock size={11} className="text-slate-400" />{data.meta.updatedOn ? fmtDate(data.meta.updatedOn) : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* ===== LIVE SUMMARY CARDS (locked) ===== */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <h3 className="text-sm font-bold text-slate-800">Live Summary</h3>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500"><Lock size={10} /> auto-calculated · read-only</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
          <StatCard tone="big" label="Total Number of Chemicals" value={summary.total} sub="Sections A + B + C + D" />
          <StatCard label="Production Chemicals" value={summary.counts.production} />
          <StatCard label="Commodity Chemicals" value={summary.counts.commodity} />
          <StatCard label="Solvents" value={summary.counts.solvents} />
          <StatCard label="Others (Utility/Maintenance)" value={summary.counts.others} />
          <StatCard tone="warn" label="Expiring Soon (Yellow)" value={summary.warn.length} sub="≤ 60 days / SDS renewal due" />
          <StatCard label="ZDHC Level 1" value={summary.l1} sub={`${pct(summary.l1, summary.compliant)} of compliant`} />
          <StatCard label="ZDHC Level 2" value={summary.l2} sub={`${pct(summary.l2, summary.compliant)} of compliant`} />
          <StatCard label="ZDHC Level 3" value={summary.l3} sub={`${pct(summary.l3, summary.compliant)} of compliant`} />
          <StatCard tone="good" label="Compliant Chemicals (L1+L2+L3)" value={summary.compliant} sub={`${pct(summary.compliant, summary.zdhcScope)} of ${summary.zdhcScope} (Production + Others)`} />
          <StatCard label="Non-Registered / Pending" value={summary.pending} sub={`${pct(summary.pending, summary.zdhcScope)} of ${summary.zdhcScope}`} />
          <StatCard tone="bad" label="Expired Chemicals / Outdated SDS (Red)" value={summary.bad.length} sub="expiry ≤ 0 days / SDS > 1095 days" />
        </div>
      </div>

      {/* ===== EXPORT & PRINT CONTROL PANEL ===== */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-bold text-slate-800">Export & Print Control Panel</h3>
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-slate-500">Apply to all:</span>
            <button type="button" onClick={() => applyAllFormat('short')} className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700">Short Form</button>
            <button type="button" onClick={() => applyAllFormat('detailed')} className="px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700">Detailed Form</button>
          </div>
        </div>
        <div className="grid md:grid-cols-2 gap-3">
          {SECTIONS.map((s) => (
            <div key={s.id} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${exportSel[s.id] ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-slate-50'}`}>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox" checked={exportSel[s.id]}
                  onChange={(e) => setExportSel((prev) => ({ ...prev, [s.id]: e.target.checked }))}
                />
                {s.id === 'production' ? 'Production Chemicals' : s.id === 'commodity' ? 'Commodity Chemicals' : s.id === 'solvents' ? 'Solvents' : 'Others (Utility/Maintenance)'}
                <span className="text-[10px] font-normal text-slate-500">({summary.counts[s.id]})</span>
              </label>
              <div className="inline-flex rounded-md overflow-hidden border border-slate-300 text-[10px] font-bold">
                <button
                  type="button" disabled={!exportSel[s.id]}
                  onClick={() => setExportFmt((prev) => ({ ...prev, [s.id]: 'short' }))}
                  className={`px-2 py-1 ${exportFmt[s.id] === 'short' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'} disabled:opacity-50`}
                >
                  Short Form (Audit Summary)
                </button>
                <button
                  type="button" disabled={!exportSel[s.id]}
                  onClick={() => setExportFmt((prev) => ({ ...prev, [s.id]: 'detailed' }))}
                  className={`px-2 py-1 ${exportFmt[s.id] === 'detailed' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'} disabled:opacity-50`}
                >
                  Detailed Full Form (CIL 2.0)
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <button
            type="button" onClick={handlePrint}
            disabled={!SECTION_IDS.some((id) => exportSel[id])}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-bold"
          >
            <Printer size={14} /> Print / PDF
          </button>
          <button
            type="button" onClick={handleExcel}
            disabled={!SECTION_IDS.some((id) => exportSel[id])}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
          >
            <FileSpreadsheet size={14} /> Excel (.xls)
          </button>
          <p className="text-[11px] text-slate-500">
            Print sheet includes the Epyllion logo, unit metadata and Prepared By / Checked By / Approved By signature blocks. Blank rows are skipped.
          </p>
        </div>
      </div>

      {/* ===== SECTION TABS + TABLE ===== */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex flex-wrap gap-2 mb-4">
          {SECTIONS.map((s) => {
            const badCount = summary.bad.filter((a) => a.section === s.id).length;
            const warnCount = summary.warn.filter((a) => a.section === s.id).length;
            const active = s.id === activeSection;
            return (
              <button
                key={s.id} type="button" onClick={() => setActiveSection(s.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-bold transition-colors ${active ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
              >
                {s.tab}
                <span className={`px-1.5 rounded-full text-[10px] ${active ? 'bg-white/25' : 'bg-slate-100 text-slate-600'}`}>{summary.counts[s.id]}</span>
                {badCount > 0 && <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#DC143C' }} title={`${badCount} expired`} />}
                {badCount === 0 && warnCount > 0 && <span className="w-2.5 h-2.5 rounded-full bg-amber-400" title={`${warnCount} expiring soon`} />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800">{activeDef.title}</h3>
            <p className="text-[11px] text-slate-500 max-w-3xl">{activeDef.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold text-slate-500 uppercase mr-1">Show tiers:</span>
            {TIER_ORDER.map((t) => (
              <button
                key={t} type="button"
                onClick={() => setTiers((prev) => ({ ...prev, [t]: !prev[t] }))}
                className={`px-2 py-1 rounded-md border text-[10px] font-bold ${tiers[t] ? TIER_STYLE[t].chip : 'bg-white text-slate-400 border-slate-300'}`}
              >
                {tiers[t] && <Check size={10} className="inline mr-1" />}{t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 mb-3 text-[10px] text-slate-600">
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500" /> Green: valid (expiry &gt; 60 days, SDS &lt; 3 yrs)</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-400" /> Yellow: expiring in 1–60 days / SDS within 60 days of 3 yrs</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ backgroundColor: '#DC143C' }} /> Red: expired (≤ 0 days) / SDS &gt; 1095 days</span>
          <span className="inline-flex items-center gap-1"><Lock size={10} /> Locked auto-calculated cells</span>
        </div>

        <div {...gridHandlers}>
          <SectionTable
            key={activeSection}
            section={activeDef}
            rows={data.rows[activeSection]}
            tiers={tiers}
            readOnly={readOnly || !ready}
            todayMs={todayMs}
            onCell={setCell}
            onAdd={addRow}
            onRemove={removeRow}
          />
        </div>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-xs text-emerald-800">
            {manualSaveState.savedAt && <span className="font-semibold"><CheckCircle2 size={13} className="mr-1 inline" />Saved to Cloud! {manualSaveState.savedAt}</span>}
            {manualSaveState.error && <span role="alert" className="font-semibold text-red-700">{manualSaveState.error}</span>}
          </div>
          <button
            type="button"
            onClick={() => { void saveChemicalInventory(); }}
            disabled={!ready || manualSaveState.saving}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save size={15} /> Save Chemical Inventory
          </button>
        </div>
      )}
    </div>
  );
};

export default ChemicalInventoryForm;