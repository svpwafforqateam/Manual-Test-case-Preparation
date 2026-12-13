import {
  CoverageDimensionConfig,
  DesignTechniqueConfig,
} from "../config/config-loader.js";
import { Stage1Result } from "../schemas/spec.schema.js";
import { Stage2Result, Stage3Result } from "../schemas/assets.schema.js";
import {
  PlannedSubScenario,
  RequirementItem,
  Stage4Result,
  WorkPackage,
} from "../schemas/plan.schema.js";

export interface Stage4Options {
  stage1: Stage1Result;
  stage2: Stage2Result;
  stage3: Stage3Result;
  techniques: DesignTechniqueConfig[];
  dimensions: CoverageDimensionConfig[];
}

function selectApplicableDimensions(
  corpusLower: string,
  hasPlans: boolean,
  hasRoles: boolean,
  hasImagesOrUi: boolean,
  dimensions: CoverageDimensionConfig[],
): CoverageDimensionConfig[] {
  return dimensions.filter((dim) => {
    if (dim.alwaysApplicable) return true;
    if (dim.id === "DIM_07" && (hasPlans || hasRoles)) return true;
    if (dim.id === "DIM_14" && hasPlans) return true;
    if (dim.id === "DIM_15" && hasRoles) return true;
    if (dim.id === "DIM_09" && hasImagesOrUi) return true;
    return dim.keywords.some((kw) => corpusLower.includes(kw.toLowerCase()));
  });
}

function selectTechniquesForPass(
  pass: "functional" | "dimensions" | "ui-addons",
  corpusLower: string,
  techniques: DesignTechniqueConfig[],
): string[] {
  if (pass === "functional") {
    const base = ["EP", "BVA", "UC"];
    if (/state|status|enable|disable|toggle|active|inactive|draft|archive|delete|cancel/i.test(corpusLower)) {
      base.push("ST");
    }
    if (/create|edit|update|delete|save|add|remove|duplicate|bulk/i.test(corpusLower)) {
      base.push("CRUD");
    }
    if (/rule|tier|plan|role|if |when |discount|tax|condition|combination/i.test(corpusLower)) {
      base.push("DT");
    }
    if (/start|end|min|max|between|range|before|after|greater|less|dependent/i.test(corpusLower)) {
      base.push("DA");
    }
    return techniques.filter((t) => base.includes(t.code)).map((t) => t.code);
  }

  if (pass === "dimensions") {
    const base = ["EG", "EP", "BVA"];
    if (/filter|search|dropdown|sort|multi|combination|plan|role/i.test(corpusLower)) {
      base.push("PW", "CTM", "DT");
    }
    return techniques.filter((t) => base.includes(t.code)).map((t) => t.code);
  }

  // ui-addons
  return ["EP", "BVA", "EG", "UC"];
}

export function runStage4InputSplitting(options: Stage4Options): Stage4Result {
  const start = Date.now();
  const spec = options.stage1.parsedSpec;

  if (!spec) {
    return {
      stage: "stage4_input_splitting",
      status: "BLOCKED",
      featureName: "Unknown",
      page: "Unknown",
      subPage: "Unknown",
      requirements: [],
      applicableTechniques: [],
      applicableDimensions: [],
      workPackages: [],
      summary: {
        totalScenarios: 0,
        totalPlannedSubScenarios: 0,
        totalRequirements: 0,
        totalWorkPackages: 0,
        estimatedMinTestCases: 0,
      },
      durationMs: Date.now() - start,
    };
  }

  const allRequirements: RequirementItem[] = [];
  const workPackages: WorkPackage[] = [];
  const globalTechSet = new Set<string>();
  const globalDimSet = new Set<string>();
  let reqSeq = 1;
  let totalPlannedSubScenarios = 0;

  // Global unreferenced file chunks available as shared context
  const globalFileChunks = options.stage2.files
    .filter((f) => f.status !== "INVALID" && !f.referencedInSpec)
    .flatMap((f) => f.chunks.map((c) => ({ chunkId: c.chunkId, filename: c.filename, content: c.content })));

  const topRefFiles = new Set(spec.referenceFiles ?? []);
  const topRefImages = new Set(spec.referenceImages ?? []);

  for (const scn of spec.scenarios) {
    const scnPage = scn.page ?? spec.page;
    const scnSubPage = scn.subPage ?? spec.subPage;
    const scnRequirements: RequirementItem[] = [];

    const addReq = (
      sourceType: RequirementItem["sourceType"],
      sourceRef: string,
      text: string,
      subScenarioId?: string,
    ): RequirementItem => {
      const item: RequirementItem = {
        reqId: `REQ-${String(reqSeq++).padStart(3, "0")}`,
        scenarioId: scn.scenarioId,
        subScenarioId,
        sourceType,
        sourceRef,
        text: text.trim(),
      };
      scnRequirements.push(item);
      allRequirements.push(item);
      return item;
    };

    // 1. Extract atomic requirements from scenario ACs, business rules & exact values
    scn.acceptanceCriteria.forEach((ac, i) => {
      addReq("acceptance_criterion", `${scn.scenarioId}#AC_${i + 1}`, ac);
    });
    (scn.businessRules ?? []).forEach((rule, i) => {
      addReq("business_rule", `${scn.scenarioId}#BR_${i + 1}`, rule);
    });
    (scn.exactValues ?? []).forEach((val, i) => {
      addReq("exact_value", `${scn.scenarioId}#VAL_${i + 1}`, `Exact value constraint: ${val}`);
    });

    // 2. Plan Sub Scenarios
    const plannedSubScenarios: PlannedSubScenario[] = [];
    if ((scn.subScenarios ?? []).length > 0) {
      for (const sub of scn.subScenarios ?? []) {
        const subReqIds: string[] = [];
        for (const subAc of sub.acceptanceCriteria ?? []) {
          const r = addReq(
            "acceptance_criterion",
            `${sub.subScenarioId}#AC`,
            subAc,
            sub.subScenarioId,
          );
          subReqIds.push(r.reqId);
        }
        plannedSubScenarios.push({
          subScenarioId: sub.subScenarioId,
          title: sub.title,
          details: sub.details || sub.title,
          requirementIds: subReqIds.length > 0 ? subReqIds : scnRequirements.map((r) => r.reqId),
        });
      }
    } else {
      // Synthesize crisp sub-scenarios automatically if author omitted them
      plannedSubScenarios.push({
        subScenarioId: `${scn.scenarioId}.1`,
        title: `${scn.title} — Core Flow & Validation`,
        details: scn.description,
        requirementIds: scnRequirements.map((r) => r.reqId),
      });
    }
    totalPlannedSubScenarios += plannedSubScenarios.length;

    // 3. Gather relevant file chunks for this scenario
    const scnFileNames = new Set([...(scn.relatedFiles ?? []), ...topRefFiles]);
    const relevantFileChunks = [
      ...options.stage2.files
        .filter((f) => f.status !== "INVALID" && scnFileNames.has(f.filename))
        .flatMap((f) => f.chunks.map((c) => ({ chunkId: c.chunkId, filename: c.filename, content: c.content }))),
      ...globalFileChunks,
    ];

    // 4. Gather relevant validated screenshots & grounded UI elements for this scenario
    const scnImageNames = new Set([...(scn.relatedImages ?? []), ...topRefImages]);
    const matchedImages = options.stage3.images.filter(
      (img) => img.status !== "INVALID" && (scnImageNames.has(img.filename) || !img.referencedInSpec),
    );
    const relevantImages = matchedImages.map((img) => ({
      filename: img.filename,
      screenTitle: img.screenTitle,
      screenSummary: img.screenSummary,
      uiElements: img.uiElements.map((el) => ({
        elementId: el.elementId,
        evidenceRef: el.evidenceRef,
        kind: el.kind,
        label: el.label,
        placeholderOrValue: el.placeholderOrValue,
        required: el.required,
        state: el.state,
      })),
    }));

    // 5. Determine applicable coverage dimensions & design techniques
    const corpusText = [
      spec.applicationType,
      spec.featureName,
      spec.module,
      spec.testingScope.join(" "),
      (spec.globalBusinessRules ?? []).join(" "),
      spec.featurePlans.join(" "),
      spec.roles.join(" "),
      scn.title,
      scn.description,
      scn.acceptanceCriteria.join(" "),
      (scn.businessRules ?? []).join(" "),
      plannedSubScenarios.map((s) => `${s.title} ${s.details}`).join(" "),
      relevantFileChunks.map((c) => c.content.slice(0, 1500)).join(" "),
      relevantImages.map((i) => i.uiElements.map((e) => `${e.kind} ${e.label}`).join(" ")).join(" "),
    ]
      .join(" ")
      .toLowerCase();

    const hasImagesOrUi = spec.includeUiAddons || relevantImages.length > 0;
    const matchedDims = selectApplicableDimensions(
      corpusText,
      spec.featurePlans.length > 0,
      spec.roles.length > 0,
      hasImagesOrUi,
      options.dimensions,
    );

    const funcDims = matchedDims.filter((d) => d.pass === "functional").map((d) => d.id);
    const edgeDims = matchedDims.filter((d) => d.pass === "dimensions").map((d) => d.id);
    const uiDims = matchedDims.filter((d) => d.pass === "ui-addons").map((d) => d.id);

    const funcTechs = selectTechniquesForPass("functional", corpusText, options.techniques);
    const edgeTechs = selectTechniquesForPass("dimensions", corpusText, options.techniques);
    const uiTechs = selectTechniquesForPass("ui-addons", corpusText, options.techniques);

    [...funcTechs, ...edgeTechs, ...(hasImagesOrUi ? uiTechs : [])].forEach((t) => globalTechSet.add(t));
    matchedDims.forEach((d) => globalDimSet.add(d.id));

    // Pass A — Functional & Formal Test Design Techniques
    workPackages.push({
      sliceId: `${scn.scenarioId}__passA_functional`,
      passType: "functional",
      page: scnPage,
      subPage: scnSubPage,
      scenarioId: scn.scenarioId,
      scenarioTitle: scn.title,
      scenarioDescription: scn.description,
      plannedSubScenarios,
      requirements: scnRequirements,
      targetTechniques: funcTechs,
      targetDimensions: funcDims.length > 0 ? funcDims : ["DIM_01", "DIM_03", "DIM_04"],
      relevantFileChunks,
      relevantImages,
      targetMinCases: Math.max(4, scnRequirements.length * 2),
    });

    // Pass B — Negative, Security, RBAC, Plan Gating, Persistence & Domain Dimensions
    workPackages.push({
      sliceId: `${scn.scenarioId}__passB_dimensions`,
      passType: "dimensions",
      page: scnPage,
      subPage: scnSubPage,
      scenarioId: scn.scenarioId,
      scenarioTitle: scn.title,
      scenarioDescription: scn.description,
      plannedSubScenarios,
      requirements: scnRequirements,
      targetTechniques: edgeTechs,
      targetDimensions: edgeDims.length > 0 ? edgeDims : ["DIM_02", "DIM_06", "DIM_08", "DIM_10"],
      relevantFileChunks,
      relevantImages,
      targetMinCases: Math.max(4, edgeDims.length),
    });

    // Pass C — Grounded UI/UX, Buttons, Controls & Cursor Addons
    if (hasImagesOrUi) {
      workPackages.push({
        sliceId: `${scn.scenarioId}__passC_ui_addons`,
        passType: "ui-addons",
        page: scnPage,
        subPage: scnSubPage,
        scenarioId: scn.scenarioId,
        scenarioTitle: scn.title,
        scenarioDescription: scn.description,
        plannedSubScenarios,
        requirements: scnRequirements,
        targetTechniques: uiTechs,
        targetDimensions: uiDims.length > 0 ? uiDims : ["DIM_09"],
        relevantFileChunks: relevantFileChunks.slice(0, 2),
        relevantImages,
        targetMinCases: Math.max(
          3,
          relevantImages.reduce((acc, img) => acc + Math.min(img.uiElements.length, 6), 0),
        ),
      });
    }
  }

  const estimatedMinTestCases = workPackages.reduce((acc, wp) => acc + wp.targetMinCases, 0);

  return {
    stage: "stage4_input_splitting",
    status: workPackages.length > 0 ? "PASS" : "BLOCKED",
    featureName: spec.featureName,
    page: spec.page,
    subPage: spec.subPage,
    requirements: allRequirements,
    applicableTechniques: Array.from(globalTechSet),
    applicableDimensions: Array.from(globalDimSet),
    workPackages,
    summary: {
      totalScenarios: spec.scenarios.length,
      totalPlannedSubScenarios,
      totalRequirements: allRequirements.length,
      totalWorkPackages: workPackages.length,
      estimatedMinTestCases,
    },
    durationMs: Date.now() - start,
  };
}
