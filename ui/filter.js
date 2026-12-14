function attachFilter(select,container){
 select.onchange=()=>{for(const row of container.children)row.hidden=!!select.value&&row.dataset.value!==select.value}
}
