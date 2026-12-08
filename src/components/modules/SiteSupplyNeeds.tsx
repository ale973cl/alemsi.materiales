import Link from "next/link";
import {confirmedSupplyForSite,supplyNeedsHref,type SupplyScope} from "@/lib/supply-scope";
import {campaignPlan} from "@/lib/campaign-plan";

type SiteSurvey={id:string;campaign_id:string;installation_id:string;status:string;
 campaigns?:{label?:string|null}|null;
 installations?:{name?:string|null;contracts?:{clients?:{legal_name?:string|null}|null}|null}|null;
 survey_lines?:{id:string;shortage_qty?:number|null;materials?:{name?:string|null;unit?:string|null;presentation?:string|null}|null}[]|null;
};

export default function SiteSupplyNeeds({scope,surveys}:{scope:Extract<SupplyScope,{kind:"site"|"invalid"}>;surveys:SiteSurvey[]}){
 if(scope.kind==="invalid")return <section className="panel procurement"><h2>Necesidades no disponibles</h2><p>El enlace no identifica una campaña e instalación válidas.</p><Link href="/?vista=consolidado">Volver a Abastecimiento</Link></section>;
 const rows=confirmedSupplyForSite(surveys,scope);
 const site=rows[0];
 const installed=site?.installations;
 const lines=rows.flatMap(row=>(row.survey_lines||[]).filter(line=>Number(line.shortage_qty)>0));
 const campaign=site?.campaigns?.label;
 return <section className="panel procurement">
  <header className="supplySelection"><div><h2>{installed?.name||"Necesidades de esta instalación"}</h2><small>{[installed?.contracts?.clients?.legal_name,campaign?(campaignPlan(campaign).name||campaign):null].filter(Boolean).join(" · ")}</small></div>
   <Link href={supplyNeedsHref(scope.campaignId)}>Ver necesidades de toda la campaña →</Link></header>
  {lines.length?<div className="surveyMaterialList" aria-label="Materiales requeridos por esta instalación">{lines.map(line=><article key={line.id}><span><b>{line.materials?.name||"Material"}</b><small>{line.materials?.presentation||line.materials?.unit||""}</small></span><b>{line.shortage_qty}</b></article>)}</div>:<p className="supplyEmpty">{site?"No hay cantidades requeridas para esta instalación.":"No hay un requerimiento confirmado para esta instalación en la campaña."}</p>}
 </section>;
}
