"use client";
import {Component,type ReactNode} from "react";
export default class OperationalBoundary extends Component<{view:string;children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(error:Error){console.error("Error de interfaz ALEMSI",this.props.view,error)}
 render(){if(this.state.failed)return <section className="panel" role="alert"><h2>No fue posible mostrar {this.props.view}</h2><p>Los datos no se han vuelto a enviar. Verifica el estado antes de repetir una operación.</p><button type="button" onClick={()=>window.location.reload()}>Recargar vista</button></section>;return this.props.children}
}
