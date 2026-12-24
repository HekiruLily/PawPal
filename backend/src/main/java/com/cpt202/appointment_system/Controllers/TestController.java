package com.cpt202.appointment_system.Controllers;
import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.PostMapping;
import com.cpt202.appointment_system.Models.Groomer;
import com.cpt202.appointment_system.Services.GroomerService;

@Controller
@ManagerOnly
public class TestController {
//SQZ And WJT
//Try to connect front end and back end
    @Autowired
    private GroomerService groomerService;
    // Manager Part
    @GetMapping("/manager/groomerList")  
    public String getAllGroomers(Model model){
        model.addAttribute("groomers", groomerService.listAllGroomers());
        return "MaintainGroomer";
    }

    @GetMapping("/manager/groomerList/add")
    public String addGroomer(Model model){
        model.addAttribute("groomer", new Groomer());
        return "addGroomer";
    }
        
    
    @PostMapping("/manager/groomerList/add")
    public String addGroomer_M(@ModelAttribute("groomer") Groomer groomer){
        groomerService.addGroomer_M(groomer);
        return "redirect:/manager/groomerList";
    }



    

}
